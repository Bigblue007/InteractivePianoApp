use std::sync::{Arc, Mutex};

use midir::{Ignore, MidiInput, MidiInputConnection};
use napi::threadsafe_function::{
    ThreadsafeFunction, ThreadsafeFunctionCallMode, UnknownReturnValue,
};
use rtrb::Producer;

use crate::types::{MidiDeviceInfo, MidiEventMessage, PedalKind, RealtimeCommand};

pub type SharedMidiAudioTx = Arc<Mutex<Option<Producer<RealtimeCommand>>>>;
pub type SharedMidiJsCallback =
    Arc<Mutex<Option<Arc<ThreadsafeFunction<String, UnknownReturnValue>>>>>;

pub struct NativeMidiManager {
    connection: Option<MidiInputConnection<()>>,
    selected_id: Option<String>,
    audio_tx: SharedMidiAudioTx,
    js_callback: SharedMidiJsCallback,
}

impl NativeMidiManager {
    pub fn new(audio_tx: SharedMidiAudioTx, js_callback: SharedMidiJsCallback) -> Self {
        Self {
            connection: None,
            selected_id: None,
            audio_tx,
            js_callback,
        }
    }

    pub fn list_inputs(&self) -> Result<Vec<MidiDeviceInfo>, String> {
        let midi_in = MidiInput::new("harmonia-midi-scan")
            .map_err(|err| format!("Failed to initialize midir scanner: {err}"))?;
        let ports = midi_in.ports();
        let mut devices = Vec::with_capacity(ports.len());
        for (index, port) in ports.iter().enumerate() {
            let name = midi_in
                .port_name(port)
                .unwrap_or_else(|_| format!("MIDI Input #{index}"));
            devices.push(MidiDeviceInfo {
                id: format!("midir:{index}:{name}"),
                name,
                manufacturer: None,
                state: "connected".to_string(),
            });
        }
        Ok(devices)
    }

    pub fn select_input(&mut self, device_id: Option<&str>) -> Result<(), String> {
        // Close any previous MIDI connection first.
        self.connection = None;
        self.selected_id = None;

        let Some(target_id) = device_id else {
            return Ok(());
        };

        let mut midi_in = MidiInput::new("harmonia-midi-in")
            .map_err(|err| format!("Failed to initialize midir input: {err}"))?;
        midi_in.ignore(Ignore::ActiveSense);

        let ports = midi_in.ports();
        let mut matched_port = None;
        for (index, port) in ports.iter().enumerate() {
            let name = midi_in
                .port_name(port)
                .unwrap_or_else(|_| format!("MIDI Input #{index}"));
            let candidate_id = format!("midir:{index}:{name}");
            if candidate_id == target_id || name == target_id {
                matched_port = Some(port.clone());
                break;
            }
        }

        let port =
            matched_port.ok_or_else(|| format!("MIDI input device '{target_id}' was not found"))?;

        let audio_tx = Arc::clone(&self.audio_tx);
        let js_callback = Arc::clone(&self.js_callback);

        let conn = midi_in
            .connect(
                &port,
                "harmonia-live-midi",
                move |timestamp_us, message, _| {
                    handle_raw_midi_message(timestamp_us, message, &audio_tx, &js_callback);
                },
                (),
            )
            .map_err(|err| format!("Failed to open MIDI input '{target_id}': {err}"))?;

        self.connection = Some(conn);
        self.selected_id = Some(target_id.to_string());
        Ok(())
    }

    pub fn disconnect(&mut self) {
        self.connection = None;
        self.selected_id = None;
    }
}

pub fn parse_midi_bytes(
    timestamp_ms: f64,
    message: &[u8],
) -> Option<(Option<RealtimeCommand>, MidiEventMessage)> {
    let status = *message.first()?;
    if status >= 0xF0 {
        return None;
    }
    let command = status & 0xF0;
    let channel = status & 0x0F;
    let data1 = *message.get(1).unwrap_or(&0) & 0x7F;
    let data2 = *message.get(2).unwrap_or(&0) & 0x7F;

    match command {
        0x90 => {
            if data2 == 0 {
                Some((
                    Some(RealtimeCommand::NoteOff { midi: data1 }),
                    MidiEventMessage::NoteOff {
                        channel,
                        note: data1,
                        timestamp_ms,
                    },
                ))
            } else {
                Some((
                    Some(RealtimeCommand::NoteOn {
                        midi: data1,
                        velocity: data2,
                    }),
                    MidiEventMessage::NoteOn {
                        channel,
                        note: data1,
                        velocity: data2,
                        timestamp_ms,
                    },
                ))
            }
        }
        0x80 => Some((
            Some(RealtimeCommand::NoteOff { midi: data1 }),
            MidiEventMessage::NoteOff {
                channel,
                note: data1,
                timestamp_ms,
            },
        )),
        0xB0 => {
            let pedal_opt = match data1 {
                64 => Some(PedalKind::Sustain),
                66 => Some(PedalKind::Sostenuto),
                67 => Some(PedalKind::Soft),
                _ => None,
            };
            if let Some(pedal) = pedal_opt {
                Some((
                    Some(RealtimeCommand::Pedal {
                        pedal,
                        value: data2,
                    }),
                    MidiEventMessage::Pedal {
                        channel,
                        pedal: pedal.as_str().to_string(),
                        value: data2,
                        active: data2 >= 64,
                        timestamp_ms,
                    },
                ))
            } else {
                Some((
                    None,
                    MidiEventMessage::ControlChange {
                        channel,
                        controller: data1,
                        value: data2,
                        timestamp_ms,
                    },
                ))
            }
        }
        0xE0 => {
            let raw = (i16::from(data2) << 7) | i16::from(data1);
            let centered = raw - 8192;
            Some((
                Some(RealtimeCommand::PitchBend { value: centered }),
                MidiEventMessage::PitchBend {
                    channel,
                    value: centered,
                    timestamp_ms,
                },
            ))
        }
        _ => None,
    }
}

fn handle_raw_midi_message(
    timestamp_us: u64,
    message: &[u8],
    audio_tx: &SharedMidiAudioTx,
    js_callback: &SharedMidiJsCallback,
) {
    let timestamp_ms = (timestamp_us as f64) / 1000.0;
    let Some((audio_cmd, ui_event)) = parse_midi_bytes(timestamp_ms, message) else {
        return;
    };

    // 1. Direct lock-free push to real-time audio thread FIRST (sub-millisecond path).
    if let Some(cmd) = audio_cmd {
        if let Ok(mut guard) = audio_tx.try_lock() {
            if let Some(producer) = guard.as_mut() {
                let _ = producer.push(cmd);
            }
        }
    }

    // 2. Non-blocking lightweight copy to JS for PixiJS / notation / recording.
    if let Ok(guard) = js_callback.try_lock() {
        if let Some(tsfn) = guard.as_ref() {
            if let Ok(payload) = serde_json::to_string(&ui_event) {
                let _ = tsfn.call(Ok(payload), ThreadsafeFunctionCallMode::NonBlocking);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_note_on_velocity_zero_as_note_off() {
        let (cmd, evt) = parse_midi_bytes(12.5, &[0x90, 60, 0]).expect("parsed");
        assert!(matches!(cmd, Some(RealtimeCommand::NoteOff { midi: 60 })));
        assert!(matches!(evt, MidiEventMessage::NoteOff { note: 60, .. }));
    }

    #[test]
    fn parses_sustain_sostenuto_and_soft_pedals() {
        for (cc, expected) in [
            (64, PedalKind::Sustain),
            (66, PedalKind::Sostenuto),
            (67, PedalKind::Soft),
        ] {
            let (cmd, _) = parse_midi_bytes(1.0, &[0xB0, cc, 127]).expect("parsed");
            assert!(matches!(
                cmd,
                Some(RealtimeCommand::Pedal { pedal, value: 127 }) if pedal == expected
            ));
        }
    }
}
