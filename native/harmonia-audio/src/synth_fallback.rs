use std::f32::consts::TAU;

use crate::types::PedalKind;

const MAX_SYNTH_VOICES: usize = 64;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FallbackSynthKind {
    AcousticPiano,
    FmEpiano,
    WarmPad,
}

impl FallbackSynthKind {
    pub fn from_engine_name(name: &str) -> Self {
        match name {
            "fm-epiano" => Self::FmEpiano,
            "warm-pad" => Self::WarmPad,
            _ => Self::AcousticPiano,
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct Voice {
    active: bool,
    midi: u8,
    phase: f32,
    mod_phase: f32,
    freq_hz: f32,
    amplitude: f32,
    env: f32,
    releasing: bool,
    sustained: bool,
    sostenuto_held: bool,
    age_samples: u64,
}

impl Default for Voice {
    fn default() -> Self {
        Self {
            active: false,
            midi: 0,
            phase: 0.0,
            mod_phase: 0.0,
            freq_hz: 440.0,
            amplitude: 0.0,
            env: 0.0,
            releasing: false,
            sustained: false,
            sostenuto_held: false,
            age_samples: 0,
        }
    }
}

/// Zero-allocation polyphonic fallback synthesizer for `source.kind = "synth"` layers.
pub struct FallbackSynthLayer {
    kind: FallbackSynthKind,
    sample_rate: f32,
    gain: f32,
    pan_l: f32,
    pan_r: f32,
    detune_ratio: f32,
    release_rate: f32,
    attack_rate: f32,
    decay_rate: f32,
    voices: [Voice; MAX_SYNTH_VOICES],
    sustain_down: bool,
    sostenuto_down: bool,
    soft_down: bool,
}

impl FallbackSynthLayer {
    pub fn new(
        kind: FallbackSynthKind,
        sample_rate: u32,
        gain: f32,
        pan: f32,
        detune_cents: f32,
        release_ms: f32,
    ) -> Self {
        let sr = (sample_rate.max(8000)) as f32;
        let clamped_pan = pan.clamp(-1.0, 1.0);
        let angle = (clamped_pan + 1.0) * std::f32::consts::FRAC_PI_4;
        let safe_release_sec = release_ms.max(20.0) * 0.001;
        let (attack_sec, decay_sec) = match kind {
            FallbackSynthKind::AcousticPiano => (0.004, 1.8),
            FallbackSynthKind::FmEpiano => (0.005, 1.4),
            FallbackSynthKind::WarmPad => (0.120, 4.0),
        };
        Self {
            kind,
            sample_rate: sr,
            gain: gain.clamp(0.0, 2.0),
            pan_l: angle.cos(),
            pan_r: angle.sin(),
            detune_ratio: 2.0_f32.powf(detune_cents / 1200.0),
            release_rate: (-6.9 / (safe_release_sec * sr)).exp(),
            attack_rate: 1.0 / (attack_sec * sr).max(1.0),
            decay_rate: (-3.0 / (decay_sec * sr)).exp(),
            voices: [Voice::default(); MAX_SYNTH_VOICES],
            sustain_down: false,
            sostenuto_down: false,
            soft_down: false,
        }
    }

    pub fn note_on(&mut self, midi: u8, velocity: u8) {
        if velocity == 0 {
            self.note_off(midi);
            return;
        }
        // Retrigger existing voice or steal oldest voice without heap allocation.
        let mut slot = None;
        let mut oldest_idx = 0;
        let mut oldest_age = 0_u64;
        for (idx, voice) in self.voices.iter().enumerate() {
            if voice.active && voice.midi == midi {
                slot = Some(idx);
                break;
            }
            if !voice.active && slot.is_none() {
                slot = Some(idx);
            }
            if voice.age_samples >= oldest_age {
                oldest_age = voice.age_samples;
                oldest_idx = idx;
            }
        }
        let target_idx = slot.unwrap_or(oldest_idx);
        let base_freq = 440.0 * 2.0_f32.powf((f32::from(midi) - 69.0) / 12.0);
        let soft_scale = if self.soft_down { 0.72 } else { 1.0 };
        self.voices[target_idx] = Voice {
            active: true,
            midi,
            phase: 0.0,
            mod_phase: 0.0,
            freq_hz: base_freq * self.detune_ratio,
            amplitude: (f32::from(velocity) / 127.0) * 0.24 * soft_scale * self.gain,
            env: 0.0,
            releasing: false,
            sustained: false,
            sostenuto_held: false,
            age_samples: 0,
        };
    }

    pub fn note_off(&mut self, midi: u8) {
        for voice in &mut self.voices {
            if voice.active && voice.midi == midi && !voice.releasing {
                if self.sustain_down || (voice.sostenuto_held && self.sostenuto_down) {
                    voice.sustained = true;
                } else {
                    voice.releasing = true;
                }
            }
        }
    }

    pub fn set_pedal(&mut self, pedal: PedalKind, value: u8) {
        let down = value >= 64;
        match pedal {
            PedalKind::Sustain => {
                self.sustain_down = down;
                if !down {
                    for voice in &mut self.voices {
                        if voice.active
                            && voice.sustained
                            && !(voice.sostenuto_held && self.sostenuto_down)
                        {
                            voice.sustained = false;
                            voice.releasing = true;
                        }
                    }
                }
            }
            PedalKind::Sostenuto => {
                if down && !self.sostenuto_down {
                    for voice in &mut self.voices {
                        if voice.active && !voice.releasing {
                            voice.sostenuto_held = true;
                        }
                    }
                } else if !down && self.sostenuto_down {
                    for voice in &mut self.voices {
                        if voice.active && voice.sostenuto_held {
                            voice.sostenuto_held = false;
                            if voice.sustained && !self.sustain_down {
                                voice.sustained = false;
                                voice.releasing = true;
                            }
                        }
                    }
                }
                self.sostenuto_down = down;
            }
            PedalKind::Soft => {
                self.soft_down = down;
            }
        }
    }

    pub fn stop_all(&mut self, force: bool) {
        for voice in &mut self.voices {
            if force {
                voice.active = false;
                voice.env = 0.0;
            } else if voice.active {
                voice.sustained = false;
                voice.sostenuto_held = false;
                voice.releasing = true;
            }
        }
    }

    pub fn active_voice_count(&self) -> u32 {
        self.voices.iter().filter(|v| v.active).count() as u32
    }

    pub fn render_add(&mut self, left: &mut [f32], right: &mut [f32]) {
        let frames = left.len().min(right.len());
        let sr = self.sample_rate;
        for voice in &mut self.voices {
            if !voice.active {
                continue;
            }
            let inc = TAU * voice.freq_hz / sr;
            for idx in 0..frames {
                if voice.releasing {
                    voice.env *= self.release_rate;
                    if voice.env < 0.0002 {
                        voice.active = false;
                        break;
                    }
                } else if voice.age_samples < (1.0 / self.attack_rate) as u64 {
                    voice.env = (voice.env + self.attack_rate).min(1.0);
                } else {
                    voice.env = (voice.env * self.decay_rate).max(0.18);
                }

                let sample = match self.kind {
                    FallbackSynthKind::AcousticPiano => {
                        let f1 = voice.phase.sin();
                        let f2 = (voice.phase * 2.0).sin() * 0.35 * voice.env;
                        let f3 = (voice.phase * 3.0).sin() * 0.12 * voice.env;
                        (f1 + f2 + f3) * 0.72
                    }
                    FallbackSynthKind::FmEpiano => {
                        let mod_val = (voice.mod_phase).sin() * 2.2 * voice.env;
                        voice.mod_phase += inc * 2.0;
                        if voice.mod_phase > TAU {
                            voice.mod_phase -= TAU;
                        }
                        (voice.phase + mod_val).sin()
                    }
                    FallbackSynthKind::WarmPad => {
                        let f1 = voice.phase.sin();
                        let f2 = (voice.phase * 0.5).sin() * 0.45;
                        let f3 = (voice.phase * 1.5).sin() * 0.25;
                        (f1 + f2 + f3) * 0.6
                    }
                };

                voice.phase += inc;
                if voice.phase > TAU {
                    voice.phase -= TAU;
                }
                voice.age_samples = voice.age_samples.saturating_add(1);

                let amp = sample * voice.env * voice.amplitude;
                left[idx] += amp * self.pan_l;
                right[idx] += amp * self.pan_r;
            }
        }
    }
}
