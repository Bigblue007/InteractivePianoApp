mod audio_backend;
pub mod dsp;
pub mod engine;
mod midi_input;
pub mod sf3_loader;
pub mod synth_fallback;
pub mod types;

use std::sync::{Arc, Mutex};

use napi::bindgen_prelude::*;
use napi::threadsafe_function::{ThreadsafeFunction, UnknownReturnValue};
use napi_derive::napi;
use rtrb::{Consumer, Producer, RingBuffer};

use crate::audio_backend::{
    list_output_devices, start_output_stream, ActiveAudioStream, StreamChannels,
};
use crate::engine::{PreparedPreset, SoundFontCache};
use crate::midi_input::{NativeMidiManager, SharedMidiAudioTx, SharedMidiJsCallback};
use crate::types::{
    DspFxConfig, PedalKind, RealtimeCommand, ResolvedPresetConfig, ShareModeConfig,
    StreamStartConfig, TelemetrySnapshot,
};

const COMMAND_QUEUE_CAPACITY: usize = 2048;
const PRESET_QUEUE_CAPACITY: usize = 4;

fn napi_err(message: impl Into<String>) -> Error {
    Error::from_reason(message.into())
}

#[napi]
pub struct NativeAudioAddon {
    active_stream: Option<ActiveAudioStream>,
    ui_cmd_tx: Option<Producer<RealtimeCommand>>,
    preset_in_tx: Option<Producer<PreparedPreset>>,
    preset_drop_rx: Option<Consumer<PreparedPreset>>,
    midi_audio_tx: SharedMidiAudioTx,
    midi_js_callback: SharedMidiJsCallback,
    midi_manager: NativeMidiManager,
    sf_cache: SoundFontCache,
    last_preset_config: Option<ResolvedPresetConfig>,
    master_volume: f32,
    active_sample_rate: u32,
}

#[napi]
impl NativeAudioAddon {
    #[napi(constructor)]
    pub fn new() -> Self {
        let midi_audio_tx: SharedMidiAudioTx = Arc::new(Mutex::new(None));
        let midi_js_callback: SharedMidiJsCallback = Arc::new(Mutex::new(None));
        let midi_manager =
            NativeMidiManager::new(Arc::clone(&midi_audio_tx), Arc::clone(&midi_js_callback));
        Self {
            active_stream: None,
            ui_cmd_tx: None,
            preset_in_tx: None,
            preset_drop_rx: None,
            midi_audio_tx,
            midi_js_callback,
            midi_manager,
            sf_cache: SoundFontCache::new(),
            last_preset_config: None,
            master_volume: 1.0,
            active_sample_rate: 48_000,
        }
    }

    fn drain_dropped_presets(&mut self) {
        if let Some(rx) = self.preset_drop_rx.as_mut() {
            while let Ok(old_preset) = rx.pop() {
                drop(old_preset);
            }
        }
    }

    #[napi]
    pub fn list_output_devices_json(&self) -> Result<String> {
        let devices = list_output_devices().map_err(napi_err)?;
        serde_json::to_string(&devices).map_err(|err| napi_err(err.to_string()))
    }

    #[napi]
    pub fn list_midi_inputs_json(&self) -> Result<String> {
        let devices = self.midi_manager.list_inputs().map_err(napi_err)?;
        serde_json::to_string(&devices).map_err(|err| napi_err(err.to_string()))
    }

    #[napi]
    pub fn set_midi_event_callback(
        &mut self,
        callback: Option<Arc<ThreadsafeFunction<String, UnknownReturnValue>>>,
    ) -> Result<()> {
        let mut guard = self
            .midi_js_callback
            .lock()
            .map_err(|_| napi_err("MIDI callback mutex poisoned"))?;
        *guard = callback;
        Ok(())
    }

    #[napi]
    pub fn select_midi_input(&mut self, device_id: Option<String>) -> Result<()> {
        self.midi_manager
            .select_input(device_id.as_deref())
            .map_err(napi_err)
    }

    #[napi]
    pub fn start_json(&mut self, config_json: String) -> Result<String> {
        let config: StreamStartConfig = serde_json::from_str(&config_json)
            .map_err(|err| napi_err(format!("Invalid StreamStartConfig JSON: {err}")))?;

        // Stop any existing audio stream cleanly first.
        self.stop_internal();

        let (ui_cmd_tx, ui_cmd_rx) = RingBuffer::new(COMMAND_QUEUE_CAPACITY);
        let (midi_cmd_tx, midi_cmd_rx) = RingBuffer::new(COMMAND_QUEUE_CAPACITY);
        let (preset_in_tx, preset_in_rx) = RingBuffer::new(PRESET_QUEUE_CAPACITY);
        let (preset_drop_tx, preset_drop_rx) = RingBuffer::new(PRESET_QUEUE_CAPACITY);

        let initial_preset = if let Some(preset_cfg) = self.last_preset_config.as_ref() {
            Some(
                PreparedPreset::build(preset_cfg, config.sample_rate, &mut self.sf_cache)
                    .map_err(napi_err)?,
            )
        } else {
            None
        };

        let channels = StreamChannels {
            ui_cmd_rx,
            midi_cmd_rx,
            preset_in_rx,
            preset_drop_tx,
            initial_preset,
            initial_master_volume: self.master_volume,
        };

        let stream = start_output_stream(&config, channels).map_err(napi_err)?;
        let snapshot = stream
            .telemetry
            .snapshot(&stream.driver_name, stream.share_mode);
        self.active_sample_rate = snapshot.sample_rate;

        if let Ok(mut guard) = self.midi_audio_tx.lock() {
            *guard = Some(midi_cmd_tx);
        }

        self.ui_cmd_tx = Some(ui_cmd_tx);
        self.preset_in_tx = Some(preset_in_tx);
        self.preset_drop_rx = Some(preset_drop_rx);
        self.active_stream = Some(stream);

        // If the negotiated OS sample rate differs from requested rate and we already had a preset,
        // rebuild it at the actual negotiated sample rate so pitch is 100% accurate.
        if self.active_sample_rate != config.sample_rate {
            if let Some(preset_cfg) = self.last_preset_config.clone() {
                let rebuilt =
                    PreparedPreset::build(&preset_cfg, self.active_sample_rate, &mut self.sf_cache)
                        .map_err(napi_err)?;
                if let Some(tx) = self.preset_in_tx.as_mut() {
                    let _ = tx.push(rebuilt);
                }
            }
        }

        serde_json::to_string(&snapshot).map_err(|err| napi_err(err.to_string()))
    }

    fn stop_internal(&mut self) {
        if let Ok(mut guard) = self.midi_audio_tx.lock() {
            *guard = None;
        }
        if let Some(stream) = self.active_stream.take() {
            stream.stop();
        }
        self.ui_cmd_tx = None;
        self.preset_in_tx = None;
        self.drain_dropped_presets();
        self.preset_drop_rx = None;
    }

    #[napi]
    pub fn stop(&mut self) -> Result<()> {
        self.stop_internal();
        Ok(())
    }

    #[napi]
    pub fn load_preset_json(&mut self, preset_json: String) -> Result<()> {
        self.drain_dropped_presets();
        let config: ResolvedPresetConfig = serde_json::from_str(&preset_json)
            .map_err(|err| napi_err(format!("Invalid ResolvedPresetConfig JSON: {err}")))?;

        let prepared = PreparedPreset::build(&config, self.active_sample_rate, &mut self.sf_cache)
            .map_err(napi_err)?;

        self.last_preset_config = Some(config);
        if let Some(tx) = self.preset_in_tx.as_mut() {
            tx.push(prepared)
                .map_err(|_| napi_err("Audio preset swap queue is full"))?;
        }
        Ok(())
    }

    #[napi]
    pub fn prewarm_soundfont(&mut self, path: String) -> Result<()> {
        self.sf_cache.get_or_load(&path).map_err(napi_err)?;
        Ok(())
    }

    #[napi]
    pub fn list_cached_soundfonts_json(&self) -> Result<String> {
        let cached = self.sf_cache.cached_paths();
        serde_json::to_string(&cached).map_err(|err| napi_err(err.to_string()))
    }

    #[napi]
    pub fn evict_cached_soundfont(&mut self, path: String) {
        self.sf_cache.evict(&path);
    }

    fn push_ui_command(&mut self, cmd: RealtimeCommand) {
        self.drain_dropped_presets();
        if let Some(tx) = self.ui_cmd_tx.as_mut() {
            let _ = tx.push(cmd);
        }
    }

    #[napi]
    pub fn note_on(&mut self, midi: u32, velocity: u32) -> Result<()> {
        if midi > 127 || velocity > 127 {
            return Err(napi_err(format!(
                "Invalid MIDI noteOn arguments: midi={midi}, velocity={velocity}"
            )));
        }
        self.push_ui_command(RealtimeCommand::NoteOn {
            midi: midi as u8,
            velocity: velocity as u8,
        });
        Ok(())
    }

    #[napi]
    pub fn note_off(&mut self, midi: u32) -> Result<()> {
        if midi > 127 {
            return Err(napi_err(format!(
                "Invalid MIDI noteOff argument: midi={midi}"
            )));
        }
        self.push_ui_command(RealtimeCommand::NoteOff { midi: midi as u8 });
        Ok(())
    }

    #[napi]
    pub fn set_pedal(&mut self, pedal: String, value: u32) -> Result<()> {
        if value > 127 {
            return Err(napi_err(format!("Invalid pedal value: {value}")));
        }
        let kind = PedalKind::from_str_name(&pedal).map_err(napi_err)?;
        self.push_ui_command(RealtimeCommand::Pedal {
            pedal: kind,
            value: value as u8,
        });
        Ok(())
    }

    #[napi]
    pub fn stop_all_notes(&mut self, force: bool) {
        self.push_ui_command(RealtimeCommand::StopAll { force });
    }

    #[napi]
    pub fn set_master_volume(&mut self, volume: f64) -> Result<()> {
        if !volume.is_finite() || !(0.0..=2.0).contains(&volume) {
            return Err(napi_err(format!(
                "Master volume must be within 0..2, received {volume}"
            )));
        }
        self.master_volume = volume as f32;
        self.push_ui_command(RealtimeCommand::SetMasterVolume {
            volume: self.master_volume,
        });
        Ok(())
    }

    #[napi]
    pub fn update_fx_json(&mut self, fx_json: String) -> Result<()> {
        let fx: DspFxConfig = serde_json::from_str(&fx_json)
            .map_err(|err| napi_err(format!("Invalid DspFxConfig JSON: {err}")))?;
        if let Some(preset) = self.last_preset_config.as_mut() {
            preset.fx = fx;
        }
        self.push_ui_command(RealtimeCommand::UpdateFx { fx });
        Ok(())
    }

    #[napi]
    pub fn play_test_tone(&mut self) {
        self.push_ui_command(RealtimeCommand::PlayTestTone);
    }

    #[napi]
    pub fn get_telemetry_json(&self) -> Result<String> {
        let snapshot = if let Some(stream) = self.active_stream.as_ref() {
            stream
                .telemetry
                .snapshot(&stream.driver_name, stream.share_mode)
        } else {
            TelemetrySnapshot {
                running: false,
                driver_name: "stopped".to_string(),
                share_mode: ShareModeConfig::Exclusive,
                sample_rate: self.active_sample_rate,
                buffer_frames: 0,
                estimated_latency_ms: 0.0,
                underrun_count: 0,
                active_voices: 0,
                cpu_load_percent: 0.0,
            }
        };
        serde_json::to_string(&snapshot).map_err(|err| napi_err(err.to_string()))
    }

    #[napi]
    pub fn reset_telemetry(&self) {
        if let Some(stream) = self.active_stream.as_ref() {
            stream.telemetry.reset_counters();
        }
    }

    #[napi]
    pub fn dispose(&mut self) {
        self.midi_manager.disconnect();
        if let Ok(mut guard) = self.midi_js_callback.lock() {
            *guard = None;
        }
        self.stop_internal();
    }
}

impl Default for NativeAudioAddon {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for NativeAudioAddon {
    fn drop(&mut self) {
        self.dispose();
    }
}
