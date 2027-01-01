use std::path::PathBuf;

use harmonia_audio::engine::{PreparedPreset, RealtimeAudioEngine, SoundFontCache};
use harmonia_audio::types::{
    ChorusFxConfig, DspFxConfig, EqFxConfig, LimiterFxConfig, MidiRangeConfig, RealtimeCommand,
    ResolvedLayerSource, ResolvedPresetConfig, ResolvedSoundLayer, ReverbFxConfig,
    VelocityCurveConfig,
};

fn fx_profile(name: &str) -> DspFxConfig {
    match name {
        "concert-hall" => DspFxConfig {
            eq: EqFxConfig {
                enabled: true,
                low_gain_db: 0.5,
                mid_gain_db: -0.5,
                mid_frequency_hz: 1100.0,
                high_gain_db: 1.0,
            },
            chorus: ChorusFxConfig {
                enabled: false,
                mix: 0.0,
                rate_hz: 0.8,
                depth_ms: 3.0,
            },
            reverb: ReverbFxConfig {
                enabled: true,
                mix: 0.22,
                decay_sec: 1.8,
                pre_delay_ms: 18.0,
                damping_hz: 6500.0,
            },
            limiter: LimiterFxConfig {
                enabled: true,
                threshold_db: -1.5,
                release_ms: 120.0,
            },
        },
        "epiano" => DspFxConfig {
            eq: EqFxConfig {
                enabled: true,
                low_gain_db: 1.0,
                mid_gain_db: 0.5,
                mid_frequency_hz: 1400.0,
                high_gain_db: 1.5,
            },
            chorus: ChorusFxConfig {
                enabled: true,
                mix: 0.22,
                rate_hz: 0.65,
                depth_ms: 1.2,
            },
            reverb: ReverbFxConfig {
                enabled: true,
                mix: 0.18,
                decay_sec: 1.4,
                pre_delay_ms: 14.0,
                damping_hz: 7000.0,
            },
            limiter: LimiterFxConfig {
                enabled: true,
                threshold_db: -1.5,
                release_ms: 120.0,
            },
        },
        "organ" => DspFxConfig {
            eq: EqFxConfig {
                enabled: true,
                low_gain_db: 1.5,
                mid_gain_db: 1.0,
                mid_frequency_hz: 950.0,
                high_gain_db: 0.5,
            },
            chorus: ChorusFxConfig {
                enabled: true,
                mix: 0.18,
                rate_hz: 0.8,
                depth_ms: 0.8,
            },
            reverb: ReverbFxConfig {
                enabled: true,
                mix: 0.16,
                decay_sec: 1.3,
                pre_delay_ms: 12.0,
                damping_hz: 6200.0,
            },
            limiter: LimiterFxConfig {
                enabled: true,
                threshold_db: -1.5,
                release_ms: 100.0,
            },
        },
        "strings" => DspFxConfig {
            eq: EqFxConfig {
                enabled: true,
                low_gain_db: 1.0,
                mid_gain_db: 0.5,
                mid_frequency_hz: 1200.0,
                high_gain_db: 1.2,
            },
            chorus: ChorusFxConfig {
                enabled: true,
                mix: 0.20,
                rate_hz: 0.45,
                depth_ms: 1.4,
            },
            reverb: ReverbFxConfig {
                enabled: true,
                mix: 0.30,
                decay_sec: 2.6,
                pre_delay_ms: 24.0,
                damping_hz: 5600.0,
            },
            limiter: LimiterFxConfig {
                enabled: true,
                threshold_db: -1.5,
                release_ms: 150.0,
            },
        },
        _ => DspFxConfig::default(),
    }
}

fn curve(name: &str) -> VelocityCurveConfig {
    match name {
        "soft" => VelocityCurveConfig::Soft,
        "hard" => VelocityCurveConfig::Hard,
        _ => VelocityCurveConfig::Linear,
    }
}

fn to_dbfs(val: f32) -> f32 {
    if val <= 1e-6 {
        -120.0
    } else {
        20.0 * val.log10()
    }
}

/// Simple 1st-order high-pass filter (~2 kHz @ 48 kHz) energy ratio to quantify brightness/harshness.
fn measure_hf_ratio(samples: &[f32], sample_rate: f32) -> f32 {
    let rc = 1.0 / (2.0 * std::f32::consts::PI * 2000.0);
    let dt = 1.0 / sample_rate;
    let alpha = rc / (rc + dt);
    let mut prev_x = 0.0_f32;
    let mut prev_y = 0.0_f32;
    let mut total_e = 0.0_f64;
    let mut hf_e = 0.0_f64;
    for &x in samples {
        let y = alpha * (prev_y + x - prev_x);
        prev_x = x;
        prev_y = y;
        total_e += f64::from(x) * f64::from(x);
        hf_e += f64::from(y) * f64::from(y);
    }
    if total_e <= 1e-12 {
        0.0
    } else {
        ((hf_e / total_e).sqrt() * 100.0) as f32
    }
}

fn measure_scenario(
    preset_cfg: &ResolvedPresetConfig,
    cache: &mut SoundFontCache,
    notes: &[u8],
    velocity: u8,
) -> (f32, f32, f32, f32) {
    let sr = 48_000_u32;
    let mut engine = RealtimeAudioEngine::new(sr, 256);
    let prepared = PreparedPreset::build(preset_cfg, sr, cache).expect("preset build");
    engine.swap_preset(prepared);
    for &n in notes {
        engine.apply_command(RealtimeCommand::NoteOn { midi: n, velocity });
    }

    let total_frames = 24_000; // 500 ms
    let mut all_l = Vec::with_capacity(total_frames);
    let mut all_r = Vec::with_capacity(total_frames);
    let mut l = vec![0.0_f32; 144];
    let mut r = vec![0.0_f32; 144];
    while all_l.len() < total_frames {
        let n = (total_frames - all_l.len()).min(144);
        engine.render_block(&mut l[..n], &mut r[..n]);
        all_l.extend_from_slice(&l[..n]);
        all_r.extend_from_slice(&r[..n]);
    }

    let mut peak = 0.0_f32;
    let mut sum_sq = 0.0_f64;
    let mut limiter_hits = 0_usize;
    let threshold = 10.0_f32.powf(-1.5 / 20.0); // ~0.841
    for (&sl, &sr_v) in all_l.iter().zip(all_r.iter()) {
        let p = sl.abs().max(sr_v.abs());
        if p > peak {
            peak = p;
        }
        if p >= threshold * 0.98 {
            limiter_hits += 1;
        }
        sum_sq += 0.5 * (f64::from(sl) * f64::from(sl) + f64::from(sr_v) * f64::from(sr_v));
    }
    let rms = (sum_sq / all_l.len() as f64).sqrt() as f32;
    let hf = measure_hf_ratio(&all_l, sr as f32);
    let lim_pct = (limiter_hits as f32 / all_l.len() as f32) * 100.0;
    (to_dbfs(rms), to_dbfs(peak), hf, lim_pct)
}

fn sf_preset(
    name: &str,
    path: PathBuf,
    bank: u16,
    program: u8,
    vel_curve: &str,
    fx: &str,
) -> ResolvedPresetConfig {
    ResolvedPresetConfig {
        id: name.to_string(),
        name: name.to_string(),
        velocity_curve: curve(vel_curve),
        layers: vec![ResolvedSoundLayer {
            id: "main".to_string(),
            name: name.to_string(),
            enabled: true,
            source: ResolvedLayerSource::Soundfont {
                resolved_path: path.to_string_lossy().to_string(),
                bank,
                program,
            },
            gain: 1.0,
            pan: 0.0,
            transpose: 0,
            detune_cents: 0.0,
            velocity_range: MidiRangeConfig { min: 0, max: 127 },
            key_range: MidiRangeConfig { min: 0, max: 127 },
            release_ms: 240.0,
        }],
        fx: fx_profile(fx),
    }
}

fn synth_preset(name: &str, engine: &str, vel_curve: &str, fx: &str) -> ResolvedPresetConfig {
    ResolvedPresetConfig {
        id: name.to_string(),
        name: name.to_string(),
        velocity_curve: curve(vel_curve),
        layers: vec![ResolvedSoundLayer {
            id: "main".to_string(),
            name: name.to_string(),
            enabled: true,
            source: ResolvedLayerSource::Synth {
                engine: engine.to_string(),
            },
            gain: 1.0,
            pan: 0.0,
            transpose: 0,
            detune_cents: 0.0,
            velocity_range: MidiRangeConfig { min: 0, max: 127 },
            key_range: MidiRangeConfig { min: 0, max: 127 },
            release_ms: 200.0,
        }],
        fx: fx_profile(fx),
    }
}

fn main() {
    let repo_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..");
    let sf_dir = repo_root.join("public").join("soundfonts");
    let sf3_path = std::env::var_os("APPDATA").map(|appdata| {
        PathBuf::from(appdata)
            .join("harmonia")
            .join("soundfonts")
            .join("packs")
            .join("musescore-general-sf3")
            .join("MuseScore_General.sf3")
    });

    let mut presets = vec![
        sf_preset(
            "Grand Piano (SF2)",
            sf_dir.join("Piano.SF2"),
            0,
            0,
            "soft",
            "concert-hall",
        ),
        ResolvedPresetConfig {
            id: "layered".to_string(),
            name: "Grand Piano + Warm Pad".to_string(),
            velocity_curve: VelocityCurveConfig::Soft,
            layers: vec![
                ResolvedSoundLayer {
                    id: "p".to_string(),
                    name: "Piano".to_string(),
                    enabled: true,
                    source: ResolvedLayerSource::Soundfont {
                        resolved_path: sf_dir.join("Piano.SF2").to_string_lossy().to_string(),
                        bank: 0,
                        program: 0,
                    },
                    gain: 0.95,
                    pan: 0.0,
                    transpose: 0,
                    detune_cents: 0.0,
                    velocity_range: MidiRangeConfig { min: 0, max: 127 },
                    key_range: MidiRangeConfig { min: 0, max: 127 },
                    release_ms: 280.0,
                },
                ResolvedSoundLayer {
                    id: "pad".to_string(),
                    name: "Pad".to_string(),
                    enabled: true,
                    source: ResolvedLayerSource::Synth {
                        engine: "warm-pad".to_string(),
                    },
                    gain: 0.38,
                    pan: 0.0,
                    transpose: 0,
                    detune_cents: 6.0,
                    velocity_range: MidiRangeConfig { min: 0, max: 127 },
                    key_range: MidiRangeConfig { min: 0, max: 127 },
                    release_ms: 650.0,
                },
            ],
            fx: fx_profile("concert-hall"),
        },
        sf_preset(
            "SC88 E.Piano (SF2)",
            sf_dir.join("SC88 E.Piano.SF2"),
            0,
            0,
            "linear",
            "epiano",
        ),
        sf_preset(
            "Organ B3 (SF2)",
            sf_dir.join("Organ_B3.SF2"),
            0,
            0,
            "hard",
            "organ",
        ),
        sf_preset(
            "Roland Rock Organ (SF2)",
            sf_dir.join("Roland Rock Organ.SF2"),
            0,
            0,
            "hard",
            "organ",
        ),
        synth_preset(
            "Acoustic Piano (Synth)",
            "acoustic-piano",
            "soft",
            "concert-hall",
        ),
        synth_preset("FM E.Piano (Synth)", "fm-epiano", "linear", "epiano"),
    ];

    if let Some(sf3) = sf3_path {
        if sf3.exists() {
            presets.push(sf_preset(
                "Concert Grand (SF3)",
                sf3.clone(),
                0,
                0,
                "linear",
                "concert-hall",
            ));
            presets.push(sf_preset(
                "Electric Piano (SF3)",
                sf3.clone(),
                0,
                4,
                "soft",
                "epiano",
            ));
            presets.push(sf_preset(
                "Warm Strings (SF3)",
                sf3,
                0,
                48,
                "linear",
                "strings",
            ));
        }
    }

    let mut cache = SoundFontCache::new();
    println!(
        "{:<26} | {:>10} {:>10} {:>7} | {:>10} {:>10} {:>7} | {:>10} {:>10} {:>6}",
        "Preset",
        "v64 RMS",
        "v64 Peak",
        "v64 HF%",
        "v100 RMS",
        "v100 Peak",
        "v100 HF",
        "4ch RMS",
        "4ch Peak",
        "Lim%"
    );
    println!("{}", "-".repeat(126));

    for preset in &presets {
        let (r64, p64, hf64, _) = measure_scenario(preset, &mut cache, &[60], 64);
        let (r100, p100, hf100, _) = measure_scenario(preset, &mut cache, &[60], 100);
        let (rc, pc, _, lim) = measure_scenario(preset, &mut cache, &[60, 64, 67, 72], 100);
        println!(
            "{:<26} | {:>8.1}dB {:>8.1}dB {:>6.1}% | {:>8.1}dB {:>8.1}dB {:>6.1}% | {:>8.1}dB {:>8.1}dB {:>5.1}%",
            preset.name, r64, p64, hf64, r100, p100, hf100, rc, pc, lim
        );
    }
}
