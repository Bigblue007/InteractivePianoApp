use std::collections::HashMap;
use std::f32::consts::TAU;
use std::path::Path;
use std::sync::Arc;

use rustysynth::{SoundFont, Synthesizer, SynthesizerSettings};

use crate::dsp::NativeDspChain;
use crate::sf3_loader::load_soundfont_from_path;
use crate::synth_fallback::{FallbackSynthKind, FallbackSynthLayer};
use crate::types::{
    DspFxConfig, MidiRangeConfig, PedalKind, RealtimeCommand, ResolvedLayerSource,
    ResolvedPresetConfig, VelocityCurveConfig,
};

const MAX_SOUNDFONT_CACHE_ENTRIES: usize = 4;
const GM_PERCUSSION_BANK: u16 = 128;
const GM_PERCUSSION_CHANNEL: i32 = 9;
/// Target stereo RMS (-20 dBFS = 0.10) for a mezzo-forte C-major triad (C4-E4-G4, vel=84).
/// Keeps WASAPI Exclusive comfortable and un-harsh with generous headroom for 10-note chords.
const TARGET_PRESET_TRIAD_RMS: f32 = 0.10;
const MIN_PRESET_NORM_GAIN: f32 = 0.30;
const MAX_PRESET_NORM_GAIN: f32 = 3.50;

fn midi_channel_for_bank(bank: u16) -> i32 {
    if bank == GM_PERCUSSION_BANK {
        GM_PERCUSSION_CHANNEL
    } else {
        0
    }
}

fn configure_synth_program(synth: &mut Synthesizer, bank: u16, program: u8) -> i32 {
    let channel = midi_channel_for_bank(bank);
    if channel != GM_PERCUSSION_CHANNEL {
        let bank_msb = i32::from((bank >> 7) & 0x7f);
        let bank_lsb = i32::from(bank & 0x7f);
        // Bank Select MSB (CC0), Bank Select LSB (CC32)
        synth.process_midi_message(channel, 0xB0, 0, bank_msb);
        synth.process_midi_message(channel, 0xB0, 32, bank_lsb);
    }
    // Program Change (0xC0), Main Volume (CC7)
    synth.process_midi_message(channel, 0xC0, i32::from(program), 0);
    synth.process_midi_message(channel, 0xB0, 7, 127);
    channel
}

pub struct SoundFontCache {
    entries: HashMap<String, Arc<SoundFont>>,
    order: Vec<String>,
}

impl SoundFontCache {
    pub fn new() -> Self {
        Self {
            entries: HashMap::new(),
            order: Vec::new(),
        }
    }

    fn touch_lru(&mut self, path_str: &str) {
        if let Some(pos) = self.order.iter().position(|item| item == path_str) {
            let entry = self.order.remove(pos);
            self.order.push(entry);
        }
    }

    pub fn get_or_load(&mut self, path_str: &str) -> Result<Arc<SoundFont>, String> {
        if let Some(existing) = self.entries.get(path_str).map(Arc::clone) {
            self.touch_lru(path_str);
            return Ok(existing);
        }
        let sf = load_soundfont_from_path(Path::new(path_str))?;
        while self.order.len() >= MAX_SOUNDFONT_CACHE_ENTRIES {
            let oldest = self.order.remove(0);
            self.entries.remove(&oldest);
        }
        self.order.push(path_str.to_string());
        self.entries.insert(path_str.to_string(), Arc::clone(&sf));
        Ok(sf)
    }

    pub fn evict(&mut self, path_str: &str) {
        self.entries.remove(path_str);
        self.order.retain(|item| item != path_str);
    }

    pub fn cached_paths(&self) -> Vec<String> {
        self.order.clone()
    }
}

impl Default for SoundFontCache {
    fn default() -> Self {
        Self::new()
    }
}

enum LayerEngine {
    Soundfont {
        synth: Box<Synthesizer>,
        channel: i32,
        bank: u16,
        program: u8,
        gain: f32,
        pan_l: f32,
        pan_r: f32,
    },
    Synth(Box<FallbackSynthLayer>),
}

struct ActiveLayer {
    engine: LayerEngine,
    transpose: i8,
    key_range: MidiRangeConfig,
    velocity_range: MidiRangeConfig,
}

struct TestToneState {
    remaining_samples: usize,
    total_samples: usize,
    phase: f32,
    phase_inc: f32,
}

impl TestToneState {
    fn inactive() -> Self {
        Self {
            remaining_samples: 0,
            total_samples: 1,
            phase: 0.0,
            phase_inc: 0.0,
        }
    }

    fn trigger(&mut self, sample_rate: u32) {
        let duration_samples = (sample_rate as usize / 2).max(1); // 500 ms A4 (440 Hz)
        self.remaining_samples = duration_samples;
        self.total_samples = duration_samples;
        self.phase = 0.0;
        self.phase_inc = TAU * 440.0 / (sample_rate.max(8000) as f32);
    }

    fn render_add(&mut self, left: &mut [f32], right: &mut [f32]) {
        if self.remaining_samples == 0 {
            return;
        }
        let frames = left.len().min(right.len());
        let fade_len = (self.total_samples / 10).max(1);
        for idx in 0..frames {
            if self.remaining_samples == 0 {
                break;
            }
            let elapsed = self.total_samples - self.remaining_samples;
            let fade_in = (elapsed as f32 / fade_len as f32).min(1.0);
            let fade_out = (self.remaining_samples as f32 / fade_len as f32).min(1.0);
            let sample = self.phase.sin() * 0.22 * fade_in * fade_out;
            left[idx] += sample;
            right[idx] += sample;
            self.phase += self.phase_inc;
            if self.phase >= TAU {
                self.phase -= TAU;
            }
            self.remaining_samples -= 1;
        }
    }
}

pub struct PreparedPreset {
    pub velocity_curve: VelocityCurveConfig,
    layers: Vec<ActiveLayer>,
    pub fx: DspFxConfig,
    pub output_gain: f32,
}

impl PreparedPreset {
    /// Measures stereo RMS of a mezzo-forte C-major triad across all layers (including velocity curve)
    /// and computes a unified normalization gain so SF2, SF3, Synth and Layered presets match loudness.
    fn calibrate_rms_output_gain(&mut self, sample_rate: u32) {
        let raw_vel: u8 = 84;
        let shaped = apply_velocity_curve(raw_vel, &self.velocity_curve);
        let melodic_triad: [u8; 3] = [60, 64, 67];
        let drum_kit_probe: [u8; 3] = [36, 38, 42];

        for layer in &mut self.layers {
            let probe_notes = match &layer.engine {
                LayerEngine::Soundfont { channel, .. } if *channel == GM_PERCUSSION_CHANNEL => {
                    &drum_kit_probe
                }
                _ => &melodic_triad,
            };
            for &midi in probe_notes {
                if midi < layer.key_range.min
                    || midi > layer.key_range.max
                    || raw_vel < layer.velocity_range.min
                    || raw_vel > layer.velocity_range.max
                {
                    continue;
                }
                let transposed = (i16::from(midi) + i16::from(layer.transpose)).clamp(0, 127) as u8;
                match &mut layer.engine {
                    LayerEngine::Soundfont { synth, channel, .. } => {
                        synth.note_on(*channel, i32::from(transposed), i32::from(shaped));
                    }
                    LayerEngine::Synth(s) => {
                        s.note_on(transposed, shaped);
                    }
                }
            }
        }

        let frames = ((sample_rate as usize) * 35 / 100).clamp(2048, 16_800);
        let mut out_l = vec![0.0_f32; frames];
        let mut out_r = vec![0.0_f32; frames];
        let mut scratch_l = vec![0.0_f32; frames];
        let mut scratch_r = vec![0.0_f32; frames];

        for layer in &mut self.layers {
            match &mut layer.engine {
                LayerEngine::Soundfont {
                    synth,
                    gain,
                    pan_l,
                    pan_r,
                    ..
                } => {
                    synth.render(&mut scratch_l, &mut scratch_r);
                    let gl = *gain * *pan_l;
                    let gr = *gain * *pan_r;
                    for i in 0..frames {
                        out_l[i] += scratch_l[i] * gl;
                        out_r[i] += scratch_r[i] * gr;
                    }
                }
                LayerEngine::Synth(s) => {
                    s.render_add(&mut out_l, &mut out_r);
                }
            }
        }

        let mut sum_sq = 0.0_f64;
        for i in 0..frames {
            sum_sq += 0.5
                * (f64::from(out_l[i]) * f64::from(out_l[i])
                    + f64::from(out_r[i]) * f64::from(out_r[i]));
        }
        let rms = (sum_sq / frames as f64).sqrt() as f32;

        // Cleanly reset every layer back to silent initial state after calibration.
        for layer in &mut self.layers {
            match &mut layer.engine {
                LayerEngine::Soundfont {
                    synth,
                    bank,
                    program,
                    ..
                } => {
                    synth.reset();
                    configure_synth_program(synth, *bank, *program);
                }
                LayerEngine::Synth(s) => {
                    s.stop_all(true);
                }
            }
        }

        self.output_gain = if rms > 0.002 {
            (TARGET_PRESET_TRIAD_RMS / rms).clamp(MIN_PRESET_NORM_GAIN, MAX_PRESET_NORM_GAIN)
        } else {
            1.0
        };
    }

    /// Builds a ready-to-swap preset OFF the real-time audio thread (performs disk & SF3 decoding).
    pub fn build(
        config: &ResolvedPresetConfig,
        sample_rate: u32,
        cache: &mut SoundFontCache,
    ) -> Result<Self, String> {
        let mut layers = Vec::new();
        for layer in config.layers.iter().filter(|l| l.enabled) {
            let engine = match &layer.source {
                ResolvedLayerSource::Soundfont {
                    resolved_path,
                    bank,
                    program,
                } => {
                    let sound_font = cache.get_or_load(resolved_path)?;
                    let mut settings = SynthesizerSettings::new(sample_rate as i32);
                    settings.enable_reverb_and_chorus = false;
                    let mut synth = Synthesizer::new(&sound_font, &settings)
                        .map_err(|err| format!("Failed to create RustySynth instance: {err:?}"))?;
                    // RustySynth defaults master_volume to 0.5 (-6 dB); restore unity gain before preset RMS normalization.
                    synth.set_master_volume(1.0);
                    let channel = configure_synth_program(&mut synth, *bank, *program);

                    let clamped_pan = layer.pan.clamp(-1.0, 1.0);
                    // Unity-center stereo balance (matches StereoPannerNode at pan=0 without -3 dB drop).
                    let (pan_l, pan_r) = if clamped_pan <= 0.0 {
                        (1.0, 1.0 + clamped_pan)
                    } else {
                        (1.0 - clamped_pan, 1.0)
                    };
                    LayerEngine::Soundfont {
                        synth: Box::new(synth),
                        channel,
                        bank: *bank,
                        program: *program,
                        gain: layer.gain.clamp(0.0, 2.0),
                        pan_l,
                        pan_r,
                    }
                }
                ResolvedLayerSource::Synth { engine } => {
                    LayerEngine::Synth(Box::new(FallbackSynthLayer::new(
                        FallbackSynthKind::from_engine_name(engine),
                        sample_rate,
                        layer.gain,
                        layer.pan,
                        layer.detune_cents,
                        layer.release_ms,
                    )))
                }
            };

            layers.push(ActiveLayer {
                engine,
                transpose: layer.transpose,
                key_range: layer.key_range,
                velocity_range: layer.velocity_range,
            });
        }

        if layers.is_empty() {
            return Err(format!("Preset '{}' has no enabled layers", config.id));
        }

        let mut prepared = Self {
            velocity_curve: config.velocity_curve.clone(),
            layers,
            fx: config.fx,
            output_gain: 1.0,
        };
        prepared.calibrate_rms_output_gain(sample_rate);
        Ok(prepared)
    }
}

pub fn apply_velocity_curve(velocity: u8, curve: &VelocityCurveConfig) -> u8 {
    if velocity == 0 {
        return 0;
    }
    let normalized = f32::from(velocity) / 127.0;
    let shaped = match curve {
        VelocityCurveConfig::Linear => normalized,
        VelocityCurveConfig::Soft => normalized.powf(0.65),
        VelocityCurveConfig::Hard => normalized.powf(1.55),
        VelocityCurveConfig::Gamma { exponent } => normalized.powf(exponent.clamp(0.25, 4.0)),
    };
    (shaped * 127.0).round().clamp(1.0, 127.0) as u8
}

/// Real-time audio engine running inside the audio callback thread (zero heap allocations during render).
pub struct RealtimeAudioEngine {
    sample_rate: u32,
    preset: Option<PreparedPreset>,
    dsp: NativeDspChain,
    scratch_l: Vec<f32>,
    scratch_r: Vec<f32>,
    sustain_down: bool,
    sostenuto_down: bool,
    soft_down: bool,
    physically_held: [bool; 128],
    sostenuto_latched: [bool; 128],
    sostenuto_deferred_off: [bool; 128],
    test_tone: TestToneState,
}

impl RealtimeAudioEngine {
    pub fn new(sample_rate: u32, max_block_frames: usize) -> Self {
        let scratch_len = max_block_frames.max(4096);
        Self {
            sample_rate,
            preset: None,
            dsp: NativeDspChain::new(sample_rate, DspFxConfig::default()),
            scratch_l: vec![0.0; scratch_len],
            scratch_r: vec![0.0; scratch_len],
            sustain_down: false,
            sostenuto_down: false,
            soft_down: false,
            physically_held: [false; 128],
            sostenuto_latched: [false; 128],
            sostenuto_deferred_off: [false; 128],
            test_tone: TestToneState::inactive(),
        }
    }

    /// Swaps a pre-built preset into the audio thread without allocating.
    /// Returns the old preset so the caller can drop it off the real-time thread.
    pub fn swap_preset(&mut self, mut next: PreparedPreset) -> Option<PreparedPreset> {
        self.dsp.update_config(next.fx);
        // Reapply current sustain/soft pedal state to the new preset.
        for layer in &mut next.layers {
            match &mut layer.engine {
                LayerEngine::Soundfont { synth, channel, .. } => {
                    if self.sustain_down {
                        synth.process_midi_message(*channel, 0xB0, 64, 127);
                    }
                    if self.soft_down {
                        synth.process_midi_message(*channel, 0xB0, 67, 127);
                    }
                }
                LayerEngine::Synth(s) => {
                    s.set_pedal(PedalKind::Sustain, if self.sustain_down { 127 } else { 0 });
                    s.set_pedal(PedalKind::Soft, if self.soft_down { 127 } else { 0 });
                }
            }
        }
        self.physically_held.fill(false);
        self.sostenuto_latched.fill(false);
        self.sostenuto_deferred_off.fill(false);
        self.preset.replace(next)
    }

    pub fn apply_command(&mut self, command: RealtimeCommand) {
        match command {
            RealtimeCommand::NoteOn { midi, velocity } => self.note_on(midi, velocity),
            RealtimeCommand::NoteOff { midi } => self.note_off(midi),
            RealtimeCommand::Pedal { pedal, value } => self.set_pedal(pedal, value),
            RealtimeCommand::PitchBend { value } => self.set_pitch_bend(value),
            RealtimeCommand::StopAll { force } => self.stop_all(force),
            RealtimeCommand::SetMasterVolume { volume } => self.dsp.set_master_volume(volume),
            RealtimeCommand::UpdateFx { fx } => self.dsp.update_config(fx),
            RealtimeCommand::PlayTestTone => self.test_tone.trigger(self.sample_rate),
        }
    }

    fn note_on(&mut self, midi: u8, raw_velocity: u8) {
        if midi > 127 {
            return;
        }
        if raw_velocity == 0 {
            self.note_off(midi);
            return;
        }
        self.physically_held[usize::from(midi)] = true;
        self.sostenuto_deferred_off[usize::from(midi)] = false;

        let Some(preset) = self.preset.as_mut() else {
            return;
        };

        let mut shaped = apply_velocity_curve(raw_velocity, &preset.velocity_curve);
        if self.soft_down {
            shaped = ((f32::from(shaped) * 0.74).round() as u8).max(1);
        }

        for layer in &mut preset.layers {
            if midi < layer.key_range.min
                || midi > layer.key_range.max
                || raw_velocity < layer.velocity_range.min
                || raw_velocity > layer.velocity_range.max
            {
                continue;
            }
            let transposed = (i16::from(midi) + i16::from(layer.transpose)).clamp(0, 127) as u8;
            match &mut layer.engine {
                LayerEngine::Soundfont { synth, channel, .. } => {
                    synth.note_on(*channel, i32::from(transposed), i32::from(shaped));
                }
                LayerEngine::Synth(s) => {
                    s.note_on(transposed, shaped);
                }
            }
        }
    }

    fn note_off(&mut self, midi: u8) {
        if midi > 127 {
            return;
        }
        let idx = usize::from(midi);
        self.physically_held[idx] = false;
        if self.sostenuto_down && self.sostenuto_latched[idx] {
            self.sostenuto_deferred_off[idx] = true;
            return;
        }
        self.dispatch_note_off(midi);
    }

    fn dispatch_note_off(&mut self, midi: u8) {
        let Some(preset) = self.preset.as_mut() else {
            return;
        };
        for layer in &mut preset.layers {
            let transposed = (i16::from(midi) + i16::from(layer.transpose)).clamp(0, 127) as u8;
            match &mut layer.engine {
                LayerEngine::Soundfont { synth, channel, .. } => {
                    synth.note_off(*channel, i32::from(transposed));
                }
                LayerEngine::Synth(s) => {
                    s.note_off(transposed);
                }
            }
        }
    }

    fn set_pedal(&mut self, pedal: PedalKind, value: u8) {
        let down = value >= 64;
        match pedal {
            PedalKind::Sustain => {
                self.sustain_down = down;
                if let Some(preset) = self.preset.as_mut() {
                    for layer in &mut preset.layers {
                        match &mut layer.engine {
                            LayerEngine::Soundfont { synth, channel, .. } => {
                                synth.process_midi_message(*channel, 0xB0, 64, i32::from(value));
                            }
                            LayerEngine::Synth(s) => s.set_pedal(PedalKind::Sustain, value),
                        }
                    }
                }
            }
            PedalKind::Sostenuto => {
                if down && !self.sostenuto_down {
                    self.sostenuto_latched = self.physically_held;
                } else if !down && self.sostenuto_down {
                    for note in 0..128_u8 {
                        let idx = usize::from(note);
                        if self.sostenuto_deferred_off[idx] {
                            self.sostenuto_deferred_off[idx] = false;
                            self.dispatch_note_off(note);
                        }
                        self.sostenuto_latched[idx] = false;
                    }
                }
                self.sostenuto_down = down;
                if let Some(preset) = self.preset.as_mut() {
                    for layer in &mut preset.layers {
                        if let LayerEngine::Synth(s) = &mut layer.engine {
                            s.set_pedal(PedalKind::Sostenuto, value);
                        }
                    }
                }
            }
            PedalKind::Soft => {
                self.soft_down = down;
                if let Some(preset) = self.preset.as_mut() {
                    for layer in &mut preset.layers {
                        match &mut layer.engine {
                            LayerEngine::Soundfont { synth, channel, .. } => {
                                synth.process_midi_message(*channel, 0xB0, 67, i32::from(value));
                            }
                            LayerEngine::Synth(s) => s.set_pedal(PedalKind::Soft, value),
                        }
                    }
                }
            }
        }
    }

    fn set_pitch_bend(&mut self, value: i16) {
        let raw = (i32::from(value) + 8192).clamp(0, 16383);
        let lsb = raw & 0x7f;
        let msb = (raw >> 7) & 0x7f;
        if let Some(preset) = self.preset.as_mut() {
            for layer in &mut preset.layers {
                if let LayerEngine::Soundfont { synth, channel, .. } = &mut layer.engine {
                    synth.process_midi_message(*channel, 0xE0, lsb, msb);
                }
            }
        }
    }

    fn stop_all(&mut self, force: bool) {
        self.physically_held.fill(false);
        self.sostenuto_latched.fill(false);
        self.sostenuto_deferred_off.fill(false);
        if force {
            self.dsp.reset_state();
        }
        if let Some(preset) = self.preset.as_mut() {
            for layer in &mut preset.layers {
                match &mut layer.engine {
                    LayerEngine::Soundfont { synth, .. } => {
                        synth.note_off_all(force);
                    }
                    LayerEngine::Synth(s) => s.stop_all(force),
                }
            }
        }
    }

    pub fn active_voice_count(&self) -> u32 {
        let Some(preset) = self.preset.as_ref() else {
            return 0;
        };
        let held_notes = self.physically_held.iter().filter(|&&h| h).count() as u32;
        let latched_notes = self.sostenuto_deferred_off.iter().filter(|&&d| d).count() as u32;
        let mut total = 0_u32;
        for layer in &preset.layers {
            match &layer.engine {
                LayerEngine::Soundfont { .. } => {
                    total = total.saturating_add(held_notes.saturating_add(latched_notes));
                }
                LayerEngine::Synth(s) => {
                    total = total.saturating_add(s.active_voice_count());
                }
            }
        }
        total
    }

    /// Renders stereo frames into `out_left` and `out_right` with zero heap allocations.
    pub fn render_block(&mut self, out_left: &mut [f32], out_right: &mut [f32]) {
        let frames = out_left.len().min(out_right.len());
        out_left[..frames].fill(0.0);
        out_right[..frames].fill(0.0);

        if let Some(preset) = self.preset.as_mut() {
            let chunk_limit = self.scratch_l.len();
            let mut offset = 0;
            while offset < frames {
                let n = (frames - offset).min(chunk_limit);
                for layer in &mut preset.layers {
                    match &mut layer.engine {
                        LayerEngine::Soundfont {
                            synth,
                            gain,
                            pan_l,
                            pan_r,
                            ..
                        } => {
                            let sl = &mut self.scratch_l[..n];
                            let sr = &mut self.scratch_r[..n];
                            synth.render(sl, sr);
                            let gl = *gain * *pan_l;
                            let gr = *gain * *pan_r;
                            for i in 0..n {
                                out_left[offset + i] += sl[i] * gl;
                                out_right[offset + i] += sr[i] * gr;
                            }
                        }
                        LayerEngine::Synth(s) => {
                            s.render_add(
                                &mut out_left[offset..offset + n],
                                &mut out_right[offset..offset + n],
                            );
                        }
                    }
                }
                if (preset.output_gain - 1.0).abs() > 1e-4 {
                    let g = preset.output_gain;
                    for i in 0..n {
                        out_left[offset + i] *= g;
                        out_right[offset + i] *= g;
                    }
                }
                offset += n;
            }
        }

        self.test_tone
            .render_add(&mut out_left[..frames], &mut out_right[..frames]);
        self.dsp
            .process_buffers(&mut out_left[..frames], &mut out_right[..frames]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::ResolvedSoundLayer;

    #[test]
    fn renders_nonzero_audio_for_synth_preset_and_test_tone() {
        let mut engine = RealtimeAudioEngine::new(48_000, 256);
        let mut cache = SoundFontCache::new();
        let preset_cfg = ResolvedPresetConfig {
            id: "test-synth".to_string(),
            name: "Test Synth".to_string(),
            velocity_curve: VelocityCurveConfig::Linear,
            layers: vec![ResolvedSoundLayer {
                id: "l1".to_string(),
                name: "Piano".to_string(),
                enabled: true,
                source: ResolvedLayerSource::Synth {
                    engine: "acoustic-piano".to_string(),
                },
                gain: 1.0,
                pan: 0.0,
                transpose: 0,
                detune_cents: 0.0,
                velocity_range: MidiRangeConfig { min: 0, max: 127 },
                key_range: MidiRangeConfig { min: 0, max: 127 },
                release_ms: 150.0,
            }],
            fx: DspFxConfig::default(),
        };
        let prepared =
            PreparedPreset::build(&preset_cfg, 48_000, &mut cache).expect("preset build");
        engine.swap_preset(prepared);
        engine.apply_command(RealtimeCommand::NoteOn {
            midi: 60,
            velocity: 100,
        });

        let mut left = vec![0.0_f32; 256];
        let mut right = vec![0.0_f32; 256];
        engine.render_block(&mut left, &mut right);

        let peak = left
            .iter()
            .chain(right.iter())
            .fold(0.0_f32, |acc, &v| acc.max(v.abs()));
        assert!(peak > 0.01, "expected audible output, peak was {peak}");
        assert!(engine.active_voice_count() >= 1);
    }

    #[test]
    fn sostenuto_holds_latched_notes_until_released() {
        let mut engine = RealtimeAudioEngine::new(48_000, 128);
        let mut cache = SoundFontCache::new();
        let preset_cfg = ResolvedPresetConfig {
            id: "test-sost".to_string(),
            name: "Test".to_string(),
            velocity_curve: VelocityCurveConfig::Linear,
            layers: vec![ResolvedSoundLayer {
                id: "l1".to_string(),
                name: "Piano".to_string(),
                enabled: true,
                source: ResolvedLayerSource::Synth {
                    engine: "acoustic-piano".to_string(),
                },
                gain: 1.0,
                pan: 0.0,
                transpose: 0,
                detune_cents: 0.0,
                velocity_range: MidiRangeConfig { min: 0, max: 127 },
                key_range: MidiRangeConfig { min: 0, max: 127 },
                release_ms: 25.0,
            }],
            fx: DspFxConfig::default(),
        };
        let prepared =
            PreparedPreset::build(&preset_cfg, 48_000, &mut cache).expect("preset build");
        engine.swap_preset(prepared);

        engine.apply_command(RealtimeCommand::NoteOn {
            midi: 60,
            velocity: 100,
        });
        engine.apply_command(RealtimeCommand::Pedal {
            pedal: PedalKind::Sostenuto,
            value: 127,
        });
        engine.apply_command(RealtimeCommand::NoteOff { midi: 60 });
        assert!(engine.sostenuto_deferred_off[60]);

        engine.apply_command(RealtimeCommand::Pedal {
            pedal: PedalKind::Sostenuto,
            value: 0,
        });
        assert!(!engine.sostenuto_deferred_off[60]);
    }
}
