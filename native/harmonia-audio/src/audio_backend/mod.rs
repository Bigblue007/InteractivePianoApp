use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;

use rtrb::{Consumer, Producer};

use crate::engine::PreparedPreset;
use crate::types::{
    OutputDeviceInfo, RealtimeCommand, ShareModeConfig, StreamStartConfig, TelemetrySnapshot,
};

#[cfg(target_os = "windows")]
mod windows_wasapi;

#[cfg(not(target_os = "windows"))]
mod linux_cpal;

pub struct TelemetryAtomics {
    pub running: AtomicBool,
    pub sample_rate: AtomicU32,
    pub buffer_frames: AtomicU32,
    pub underrun_count: AtomicU64,
    pub active_voices: AtomicU32,
    pub cpu_load_tenths: AtomicU32,
}

impl TelemetryAtomics {
    pub fn new(sample_rate: u32, buffer_frames: u32) -> Self {
        Self {
            running: AtomicBool::new(false),
            sample_rate: AtomicU32::new(sample_rate),
            buffer_frames: AtomicU32::new(buffer_frames),
            underrun_count: AtomicU64::new(0),
            active_voices: AtomicU32::new(0),
            cpu_load_tenths: AtomicU32::new(0),
        }
    }

    pub fn reset_counters(&self) {
        self.underrun_count.store(0, Ordering::Relaxed);
    }

    pub fn snapshot(&self, driver_name: &str, share_mode: ShareModeConfig) -> TelemetrySnapshot {
        let sample_rate = self.sample_rate.load(Ordering::Relaxed).max(1);
        let buffer_frames = self.buffer_frames.load(Ordering::Relaxed);
        let estimated_latency_ms = if buffer_frames > 0 {
            (f64::from(buffer_frames) / f64::from(sample_rate)) * 1000.0
        } else {
            0.0
        };
        let cpu = (f64::from(self.cpu_load_tenths.load(Ordering::Relaxed)) / 10.0).min(100.0);

        TelemetrySnapshot {
            running: self.running.load(Ordering::Relaxed),
            driver_name: driver_name.to_string(),
            share_mode,
            sample_rate,
            buffer_frames,
            estimated_latency_ms,
            underrun_count: self.underrun_count.load(Ordering::Relaxed),
            active_voices: self.active_voices.load(Ordering::Relaxed),
            cpu_load_percent: cpu,
        }
    }
}

pub struct StreamChannels {
    pub ui_cmd_rx: Consumer<RealtimeCommand>,
    pub midi_cmd_rx: Consumer<RealtimeCommand>,
    pub preset_in_rx: Consumer<PreparedPreset>,
    pub preset_drop_tx: Producer<PreparedPreset>,
    pub initial_preset: Option<PreparedPreset>,
    pub initial_master_volume: f32,
}

pub struct ActiveAudioStream {
    pub driver_name: String,
    pub share_mode: ShareModeConfig,
    pub telemetry: Arc<TelemetryAtomics>,
    stop_fn: Option<Box<dyn FnOnce() + Send>>,
}

impl ActiveAudioStream {
    pub fn new(
        driver_name: String,
        share_mode: ShareModeConfig,
        telemetry: Arc<TelemetryAtomics>,
        stop_fn: Box<dyn FnOnce() + Send>,
    ) -> Self {
        Self {
            driver_name,
            share_mode,
            telemetry,
            stop_fn: Some(stop_fn),
        }
    }

    pub fn stop(mut self) {
        if let Some(stop) = self.stop_fn.take() {
            stop();
        }
    }
}

impl Drop for ActiveAudioStream {
    fn drop(&mut self) {
        if let Some(stop) = self.stop_fn.take() {
            stop();
        }
    }
}

pub fn list_output_devices() -> Result<Vec<OutputDeviceInfo>, String> {
    #[cfg(target_os = "windows")]
    {
        windows_wasapi::list_output_devices()
    }
    #[cfg(not(target_os = "windows"))]
    {
        linux_cpal::list_output_devices()
    }
}

pub fn start_output_stream(
    config: &StreamStartConfig,
    channels: StreamChannels,
) -> Result<ActiveAudioStream, String> {
    #[cfg(target_os = "windows")]
    {
        windows_wasapi::start_stream(config, channels)
    }
    #[cfg(not(target_os = "windows"))]
    {
        linux_cpal::start_stream(config, channels)
    }
}
