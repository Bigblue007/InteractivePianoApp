use std::f32::consts::PI;

use crate::types::{ChorusFxConfig, DspFxConfig, EqFxConfig, LimiterFxConfig, ReverbFxConfig};

#[derive(Debug, Clone, Copy, Default)]
struct BiquadCoeffs {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
}

#[derive(Debug, Clone, Copy, Default)]
struct BiquadState {
    x1: f32,
    x2: f32,
    y1: f32,
    y2: f32,
}

impl BiquadState {
    #[inline]
    fn process(&mut self, input: f32, c: &BiquadCoeffs) -> f32 {
        let output =
            c.b0 * input + c.b1 * self.x1 + c.b2 * self.x2 - c.a1 * self.y1 - c.a2 * self.y2;
        self.x2 = self.x1;
        self.x1 = input;
        self.y2 = self.y1;
        self.y1 = if output.is_finite() { output } else { 0.0 };
        self.y1
    }

    fn reset(&mut self) {
        *self = Self::default();
    }
}

fn low_shelf_coeffs(sample_rate: f32, freq_hz: f32, gain_db: f32) -> BiquadCoeffs {
    let a = 10.0_f32.powf(gain_db / 40.0);
    let w0 = 2.0 * PI * freq_hz.clamp(20.0, sample_rate * 0.45) / sample_rate;
    let cos_w0 = w0.cos();
    let sin_w0 = w0.sin();
    let alpha = sin_w0 / 2.0 * 2.0_f32.sqrt();
    let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;

    let b0 = a * ((a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha);
    let b1 = 2.0 * a * ((a - 1.0) - (a + 1.0) * cos_w0);
    let b2 = a * ((a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha);
    let a0 = (a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha;
    let a1 = -2.0 * ((a - 1.0) + (a + 1.0) * cos_w0);
    let a2 = (a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha;

    BiquadCoeffs {
        b0: b0 / a0,
        b1: b1 / a0,
        b2: b2 / a0,
        a1: a1 / a0,
        a2: a2 / a0,
    }
}

fn peaking_eq_coeffs(sample_rate: f32, freq_hz: f32, gain_db: f32, q: f32) -> BiquadCoeffs {
    let a = 10.0_f32.powf(gain_db / 40.0);
    let w0 = 2.0 * PI * freq_hz.clamp(40.0, sample_rate * 0.45) / sample_rate;
    let cos_w0 = w0.cos();
    let alpha = w0.sin() / (2.0 * q.max(0.2));

    let b0 = 1.0 + alpha * a;
    let b1 = -2.0 * cos_w0;
    let b2 = 1.0 - alpha * a;
    let a0 = 1.0 + alpha / a;
    let a1 = -2.0 * cos_w0;
    let a2 = 1.0 - alpha / a;

    BiquadCoeffs {
        b0: b0 / a0,
        b1: b1 / a0,
        b2: b2 / a0,
        a1: a1 / a0,
        a2: a2 / a0,
    }
}

fn high_shelf_coeffs(sample_rate: f32, freq_hz: f32, gain_db: f32) -> BiquadCoeffs {
    let a = 10.0_f32.powf(gain_db / 40.0);
    let w0 = 2.0 * PI * freq_hz.clamp(1000.0, sample_rate * 0.45) / sample_rate;
    let cos_w0 = w0.cos();
    let sin_w0 = w0.sin();
    let alpha = sin_w0 / 2.0 * 2.0_f32.sqrt();
    let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;

    let b0 = a * ((a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha);
    let b1 = -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w0);
    let b2 = a * ((a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha);
    let a0 = (a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha;
    let a1 = 2.0 * ((a - 1.0) - (a + 1.0) * cos_w0);
    let a2 = (a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha;

    BiquadCoeffs {
        b0: b0 / a0,
        b1: b1 / a0,
        b2: b2 / a0,
        a1: a1 / a0,
        a2: a2 / a0,
    }
}

struct CombFilter {
    buffer: Vec<f32>,
    idx: usize,
    filter_store: f32,
}

impl CombFilter {
    fn new(size: usize) -> Self {
        Self {
            buffer: vec![0.0; size.max(1)],
            idx: 0,
            filter_store: 0.0,
        }
    }

    #[inline]
    fn process(&mut self, input: f32, feedback: f32, damp1: f32, damp2: f32) -> f32 {
        let output = self.buffer[self.idx];
        self.filter_store = output * damp2 + self.filter_store * damp1;
        self.buffer[self.idx] = input + self.filter_store * feedback;
        self.idx += 1;
        if self.idx >= self.buffer.len() {
            self.idx = 0;
        }
        output
    }

    fn clear(&mut self) {
        self.buffer.fill(0.0);
        self.filter_store = 0.0;
    }
}

struct AllpassFilter {
    buffer: Vec<f32>,
    idx: usize,
}

impl AllpassFilter {
    fn new(size: usize) -> Self {
        Self {
            buffer: vec![0.0; size.max(1)],
            idx: 0,
        }
    }

    #[inline]
    fn process(&mut self, input: f32) -> f32 {
        let buffered = self.buffer[self.idx];
        let output = -input + buffered;
        self.buffer[self.idx] = input + buffered * 0.5;
        self.idx += 1;
        if self.idx >= self.buffer.len() {
            self.idx = 0;
        }
        output
    }

    fn clear(&mut self) {
        self.buffer.fill(0.0);
    }
}

struct StereoFreeverb {
    combs_l: [CombFilter; 4],
    combs_r: [CombFilter; 4],
    allpasses_l: [AllpassFilter; 2],
    allpasses_r: [AllpassFilter; 2],
    pre_delay_l: Vec<f32>,
    pre_delay_r: Vec<f32>,
    pre_delay_idx: usize,
    pre_delay_samples: usize,
    feedback: f32,
    damp1: f32,
    damp2: f32,
    mix: f32,
    enabled: bool,
    sample_rate: f32,
}

impl StereoFreeverb {
    fn new(sample_rate: f32) -> Self {
        let scale = sample_rate / 44100.0;
        let s = |n: usize| ((n as f32 * scale).round() as usize).max(16);
        let max_pre_delay = ((0.125 * sample_rate).ceil() as usize).max(16);
        Self {
            combs_l: [
                CombFilter::new(s(1116)),
                CombFilter::new(s(1188)),
                CombFilter::new(s(1277)),
                CombFilter::new(s(1356)),
            ],
            combs_r: [
                CombFilter::new(s(1116 + 23)),
                CombFilter::new(s(1188 + 23)),
                CombFilter::new(s(1277 + 23)),
                CombFilter::new(s(1356 + 23)),
            ],
            allpasses_l: [AllpassFilter::new(s(556)), AllpassFilter::new(s(441))],
            allpasses_r: [
                AllpassFilter::new(s(556 + 23)),
                AllpassFilter::new(s(441 + 23)),
            ],
            pre_delay_l: vec![0.0; max_pre_delay],
            pre_delay_r: vec![0.0; max_pre_delay],
            pre_delay_idx: 0,
            pre_delay_samples: 0,
            feedback: 0.78,
            damp1: 0.35,
            damp2: 0.65,
            mix: 0.0,
            enabled: false,
            sample_rate,
        }
    }

    fn update(&mut self, cfg: ReverbFxConfig) {
        self.enabled = cfg.enabled && cfg.mix > 0.0001;
        self.mix = cfg.mix.clamp(0.0, 1.0);
        // Map decay_sec (0.2..8.0) into stable Schroeder feedback (0.55..0.94)
        let norm_decay = ((cfg.decay_sec - 0.2) / 7.8).clamp(0.0, 1.0);
        self.feedback = 0.55 + norm_decay * 0.39;
        // Map damping_hz (500..18000) into high-frequency damping factor
        let norm_bright = ((cfg.damping_hz - 500.0) / 17500.0).clamp(0.0, 1.0);
        self.damp1 = 0.65 - norm_bright * 0.55;
        self.damp2 = 1.0 - self.damp1;
        let max_len = self.pre_delay_l.len().saturating_sub(1);
        self.pre_delay_samples =
            ((cfg.pre_delay_ms.clamp(0.0, 120.0) * 0.001 * self.sample_rate) as usize).min(max_len);
    }

    #[inline]
    fn process_sample(&mut self, left: f32, right: f32) -> (f32, f32) {
        if !self.enabled {
            return (left, right);
        }

        let len = self.pre_delay_l.len();
        self.pre_delay_l[self.pre_delay_idx] = left;
        self.pre_delay_r[self.pre_delay_idx] = right;
        let read_idx = (self.pre_delay_idx + len - self.pre_delay_samples) % len;
        let delayed_l = self.pre_delay_l[read_idx];
        let delayed_r = self.pre_delay_r[read_idx];
        self.pre_delay_idx = (self.pre_delay_idx + 1) % len;

        let mono_in = (delayed_l + delayed_r) * 0.015;
        let mut wet_l = 0.0;
        let mut wet_r = 0.0;
        for comb in &mut self.combs_l {
            wet_l += comb.process(mono_in, self.feedback, self.damp1, self.damp2);
        }
        for comb in &mut self.combs_r {
            wet_r += comb.process(mono_in, self.feedback, self.damp1, self.damp2);
        }
        for ap in &mut self.allpasses_l {
            wet_l = ap.process(wet_l);
        }
        for ap in &mut self.allpasses_r {
            wet_r = ap.process(wet_r);
        }

        let dry = 1.0 - self.mix * 0.2;
        (
            left * dry + wet_l * self.mix,
            right * dry + wet_r * self.mix,
        )
    }

    fn clear(&mut self) {
        for c in &mut self.combs_l {
            c.clear();
        }
        for c in &mut self.combs_r {
            c.clear();
        }
        for ap in &mut self.allpasses_l {
            ap.clear();
        }
        for ap in &mut self.allpasses_r {
            ap.clear();
        }
        self.pre_delay_l.fill(0.0);
        self.pre_delay_r.fill(0.0);
    }
}

struct StereoChorus {
    buffer_l: Vec<f32>,
    buffer_r: Vec<f32>,
    write_idx: usize,
    lfo_phase: f32,
    sample_rate: f32,
    enabled: bool,
    mix: f32,
    rate_hz: f32,
    depth_samples: f32,
    base_delay_samples: f32,
}

impl StereoChorus {
    fn new(sample_rate: f32) -> Self {
        let max_samples = ((0.045 * sample_rate).ceil() as usize).max(64);
        Self {
            buffer_l: vec![0.0; max_samples],
            buffer_r: vec![0.0; max_samples],
            write_idx: 0,
            lfo_phase: 0.0,
            sample_rate,
            enabled: false,
            mix: 0.0,
            rate_hz: 0.8,
            depth_samples: 0.003 * sample_rate,
            base_delay_samples: 0.012 * sample_rate,
        }
    }

    fn update(&mut self, cfg: ChorusFxConfig) {
        self.enabled = cfg.enabled && cfg.mix > 0.0001;
        self.mix = cfg.mix.clamp(0.0, 1.0);
        self.rate_hz = cfg.rate_hz.clamp(0.1, 5.0);
        self.depth_samples = cfg.depth_ms.clamp(0.5, 15.0) * 0.001 * self.sample_rate;
        self.base_delay_samples = 0.012 * self.sample_rate;
    }

    #[inline]
    fn read_linear(buf: &[f32], write_idx: usize, delay_samples: f32) -> f32 {
        let len = buf.len() as f32;
        let mut pos = write_idx as f32 - delay_samples;
        while pos < 0.0 {
            pos += len;
        }
        let idx0 = (pos as usize) % buf.len();
        let idx1 = (idx0 + 1) % buf.len();
        let frac = pos - pos.floor();
        buf[idx0] * (1.0 - frac) + buf[idx1] * frac
    }

    #[inline]
    fn process_sample(&mut self, left: f32, right: f32) -> (f32, f32) {
        if !self.enabled {
            return (left, right);
        }

        self.buffer_l[self.write_idx] = left;
        self.buffer_r[self.write_idx] = right;

        let lfo_l = self.lfo_phase.sin();
        let lfo_r = (self.lfo_phase + PI * 0.5).sin();
        self.lfo_phase += 2.0 * PI * self.rate_hz / self.sample_rate;
        if self.lfo_phase >= 2.0 * PI {
            self.lfo_phase -= 2.0 * PI;
        }

        let max_delay = (self.buffer_l.len().saturating_sub(3)) as f32;
        let delay_l = (self.base_delay_samples + lfo_l * self.depth_samples).clamp(2.0, max_delay);
        let delay_r = (self.base_delay_samples + lfo_r * self.depth_samples).clamp(2.0, max_delay);

        let wet_l = Self::read_linear(&self.buffer_l, self.write_idx, delay_l);
        let wet_r = Self::read_linear(&self.buffer_r, self.write_idx, delay_r);

        self.write_idx = (self.write_idx + 1) % self.buffer_l.len();

        let dry = 1.0 - self.mix * 0.5;
        (
            left * dry + wet_l * self.mix,
            right * dry + wet_r * self.mix,
        )
    }

    fn clear(&mut self) {
        self.buffer_l.fill(0.0);
        self.buffer_r.fill(0.0);
    }
}

/// Zero-allocation real-time stereo DSP chain (3-band EQ -> Chorus -> Reverb -> Soft Limiter -> Master Gain).
pub struct NativeDspChain {
    sample_rate: f32,
    eq_enabled: bool,
    low_c: BiquadCoeffs,
    mid_c: BiquadCoeffs,
    high_c: BiquadCoeffs,
    low_l: BiquadState,
    low_r: BiquadState,
    mid_l: BiquadState,
    mid_r: BiquadState,
    high_l: BiquadState,
    high_r: BiquadState,
    chorus: StereoChorus,
    reverb: StereoFreeverb,
    limiter_enabled: bool,
    limiter_threshold: f32,
    limiter_release_coeff: f32,
    limiter_envelope: f32,
    target_master_volume: f32,
    current_master_volume: f32,
    gain_smooth_coeff: f32,
}

impl NativeDspChain {
    pub fn new(sample_rate: u32, config: DspFxConfig) -> Self {
        let sr = (sample_rate.max(8000)) as f32;
        let mut chain = Self {
            sample_rate: sr,
            eq_enabled: false,
            low_c: BiquadCoeffs::default(),
            mid_c: BiquadCoeffs::default(),
            high_c: BiquadCoeffs::default(),
            low_l: BiquadState::default(),
            low_r: BiquadState::default(),
            mid_l: BiquadState::default(),
            mid_r: BiquadState::default(),
            high_l: BiquadState::default(),
            high_r: BiquadState::default(),
            chorus: StereoChorus::new(sr),
            reverb: StereoFreeverb::new(sr),
            limiter_enabled: true,
            limiter_threshold: 0.89,
            limiter_release_coeff: 0.999,
            limiter_envelope: 0.0,
            target_master_volume: 1.0,
            current_master_volume: 1.0,
            gain_smooth_coeff: (-1.0 / (0.015 * sr)).exp(),
        };
        chain.update_config(config);
        chain
    }

    pub fn update_config(&mut self, config: DspFxConfig) {
        self.update_eq(config.eq);
        self.chorus.update(config.chorus);
        self.reverb.update(config.reverb);
        self.update_limiter(config.limiter);
    }

    fn update_eq(&mut self, eq: EqFxConfig) {
        self.eq_enabled = eq.enabled;
        self.low_c = low_shelf_coeffs(self.sample_rate, 180.0, eq.low_gain_db.clamp(-12.0, 12.0));
        self.mid_c = peaking_eq_coeffs(
            self.sample_rate,
            eq.mid_frequency_hz.clamp(200.0, 5000.0),
            eq.mid_gain_db.clamp(-12.0, 12.0),
            1.0,
        );
        self.high_c =
            high_shelf_coeffs(self.sample_rate, 4800.0, eq.high_gain_db.clamp(-12.0, 12.0));
    }

    fn update_limiter(&mut self, limiter: LimiterFxConfig) {
        self.limiter_enabled = limiter.enabled;
        let db = limiter.threshold_db.clamp(-12.0, 0.0);
        self.limiter_threshold = 10.0_f32.powf(db / 20.0);
        let release_sec = limiter.release_ms.clamp(20.0, 500.0) * 0.001;
        self.limiter_release_coeff = (-1.0 / (release_sec * self.sample_rate)).exp();
    }

    pub fn set_master_volume(&mut self, volume: f32) {
        self.target_master_volume = volume.clamp(0.0, 2.0);
    }

    pub fn reset_state(&mut self) {
        self.low_l.reset();
        self.low_r.reset();
        self.mid_l.reset();
        self.mid_r.reset();
        self.high_l.reset();
        self.high_r.reset();
        self.chorus.clear();
        self.reverb.clear();
        self.limiter_envelope = 0.0;
    }

    pub fn process_buffers(&mut self, left: &mut [f32], right: &mut [f32]) {
        let frames = left.len().min(right.len());
        for idx in 0..frames {
            let mut l = left[idx];
            let mut r = right[idx];

            if self.eq_enabled {
                l = self.low_l.process(l, &self.low_c);
                r = self.low_r.process(r, &self.low_c);
                l = self.mid_l.process(l, &self.mid_c);
                r = self.mid_r.process(r, &self.mid_c);
                l = self.high_l.process(l, &self.high_c);
                r = self.high_r.process(r, &self.high_c);
            }

            let (cl, cr) = self.chorus.process_sample(l, r);
            let (rl, rr) = self.reverb.process_sample(cl, cr);

            // Smooth master gain to prevent zipper noise / clicks on mute/volume drag
            self.current_master_volume = self.target_master_volume
                + (self.current_master_volume - self.target_master_volume) * self.gain_smooth_coeff;

            let mut out_l = rl * self.current_master_volume;
            let mut out_r = rr * self.current_master_volume;

            if self.limiter_enabled {
                let peak = out_l.abs().max(out_r.abs());
                if peak > self.limiter_envelope {
                    self.limiter_envelope = peak;
                } else {
                    self.limiter_envelope =
                        peak + (self.limiter_envelope - peak) * self.limiter_release_coeff;
                }
                if self.limiter_envelope > self.limiter_threshold {
                    let gain = self.limiter_threshold / self.limiter_envelope.max(1e-6);
                    out_l *= gain;
                    out_r *= gain;
                }
            }

            // Smooth soft-knee ceiling above 0.89 (-1.0 dBFS) to avoid harsh digital clipping
            // in bit-perfect WASAPI Exclusive mode.
            left[idx] = soft_clip_ceiling(out_l);
            right[idx] = soft_clip_ceiling(out_r);
        }
    }
}

#[inline]
fn soft_clip_ceiling(x: f32) -> f32 {
    const KNEE: f32 = 0.89;
    if !x.is_finite() {
        return 0.0;
    }
    let abs_x = x.abs();
    if abs_x <= KNEE {
        x
    } else {
        let excess = abs_x - KNEE;
        let compressed = KNEE + (1.0 - KNEE) * (excess / (1.0 - KNEE)).tanh();
        compressed.copysign(x).clamp(-1.0, 1.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limiter_prevents_clipping_and_keeps_samples_finite() {
        let mut dsp = NativeDspChain::new(48_000, DspFxConfig::default());
        dsp.set_master_volume(1.5);
        let mut left = vec![2.5_f32; 256];
        let mut right = vec![-2.5_f32; 256];
        dsp.process_buffers(&mut left, &mut right);
        for (&l, &r) in left.iter().zip(right.iter()) {
            assert!(l.is_finite() && l.abs() <= 1.0);
            assert!(r.is_finite() && r.abs() <= 1.0);
        }
    }
}
