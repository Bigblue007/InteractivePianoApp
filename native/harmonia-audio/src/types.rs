use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ShareModeConfig {
    Exclusive,
    SharedLowLatency,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamStartConfig {
    pub device_id: Option<String>,
    pub share_mode: ShareModeConfig,
    pub buffer_frames: u32,
    pub sample_rate: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputDeviceInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
    pub supported_sample_rates: Vec<u32>,
    pub min_period_frames: Option<u32>,
    pub default_period_frames: Option<u32>,
    pub supports_exclusive: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MidiDeviceInfo {
    pub id: String,
    pub name: String,
    pub manufacturer: Option<String>,
    pub state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetrySnapshot {
    pub running: bool,
    pub driver_name: String,
    pub share_mode: ShareModeConfig,
    pub sample_rate: u32,
    pub buffer_frames: u32,
    pub estimated_latency_ms: f64,
    pub underrun_count: u64,
    pub active_voices: u32,
    pub cpu_load_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum VelocityCurveConfig {
    Linear,
    Soft,
    Hard,
    Gamma { exponent: f32 },
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct MidiRangeConfig {
    pub min: u8,
    pub max: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum ResolvedLayerSource {
    Soundfont {
        #[serde(rename = "resolvedPath")]
        resolved_path: String,
        bank: u16,
        program: u8,
    },
    Synth {
        engine: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedSoundLayer {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub source: ResolvedLayerSource,
    pub gain: f32,
    pub pan: f32,
    pub transpose: i8,
    pub detune_cents: f32,
    pub velocity_range: MidiRangeConfig,
    pub key_range: MidiRangeConfig,
    pub release_ms: f32,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EqFxConfig {
    pub enabled: bool,
    pub low_gain_db: f32,
    pub mid_gain_db: f32,
    pub mid_frequency_hz: f32,
    pub high_gain_db: f32,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChorusFxConfig {
    pub enabled: bool,
    pub mix: f32,
    pub rate_hz: f32,
    pub depth_ms: f32,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReverbFxConfig {
    pub enabled: bool,
    pub mix: f32,
    pub decay_sec: f32,
    pub pre_delay_ms: f32,
    pub damping_hz: f32,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LimiterFxConfig {
    pub enabled: bool,
    pub threshold_db: f32,
    pub release_ms: f32,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DspFxConfig {
    pub eq: EqFxConfig,
    pub chorus: ChorusFxConfig,
    pub reverb: ReverbFxConfig,
    pub limiter: LimiterFxConfig,
}

impl Default for DspFxConfig {
    fn default() -> Self {
        Self {
            eq: EqFxConfig {
                enabled: false,
                low_gain_db: 0.0,
                mid_gain_db: 0.0,
                mid_frequency_hz: 1000.0,
                high_gain_db: 0.0,
            },
            chorus: ChorusFxConfig {
                enabled: false,
                mix: 0.0,
                rate_hz: 0.8,
                depth_ms: 3.0,
            },
            reverb: ReverbFxConfig {
                enabled: false,
                mix: 0.0,
                decay_sec: 1.5,
                pre_delay_ms: 15.0,
                damping_hz: 6000.0,
            },
            limiter: LimiterFxConfig {
                enabled: true,
                threshold_db: -1.0,
                release_ms: 80.0,
            },
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedPresetConfig {
    pub id: String,
    pub name: String,
    pub velocity_curve: VelocityCurveConfig,
    pub layers: Vec<ResolvedSoundLayer>,
    pub fx: DspFxConfig,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PedalKind {
    Sustain,
    Sostenuto,
    Soft,
}

impl PedalKind {
    pub fn from_str_name(value: &str) -> Result<Self, String> {
        match value {
            "sustain" => Ok(Self::Sustain),
            "sostenuto" => Ok(Self::Sostenuto),
            "soft" => Ok(Self::Soft),
            other => Err(format!("Unsupported pedal kind: {other}")),
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Sustain => "sustain",
            Self::Sostenuto => "sostenuto",
            Self::Soft => "soft",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum MidiEventMessage {
    #[serde(rename_all = "camelCase")]
    NoteOn {
        channel: u8,
        note: u8,
        velocity: u8,
        timestamp_ms: f64,
    },
    #[serde(rename_all = "camelCase")]
    NoteOff {
        channel: u8,
        note: u8,
        timestamp_ms: f64,
    },
    #[serde(rename_all = "camelCase")]
    Pedal {
        channel: u8,
        pedal: String,
        value: u8,
        active: bool,
        timestamp_ms: f64,
    },
    #[serde(rename_all = "camelCase")]
    ControlChange {
        channel: u8,
        controller: u8,
        value: u8,
        timestamp_ms: f64,
    },
    #[serde(rename_all = "camelCase")]
    PitchBend {
        channel: u8,
        value: i16,
        timestamp_ms: f64,
    },
}

/// Lock-free commands consumed by the real-time audio thread.
#[derive(Debug, Clone)]
pub enum RealtimeCommand {
    NoteOn { midi: u8, velocity: u8 },
    NoteOff { midi: u8 },
    Pedal { pedal: PedalKind, value: u8 },
    PitchBend { value: i16 },
    StopAll { force: bool },
    SetMasterVolume { volume: f32 },
    UpdateFx { fx: DspFxConfig },
    PlayTestTone,
}
