use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Instant;

use audio_thread_priority::promote_current_thread_to_real_time;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{BufferSize, StreamConfig};

use crate::audio_backend::{ActiveAudioStream, StreamChannels, TelemetryAtomics};
use crate::engine::RealtimeAudioEngine;
use crate::types::{OutputDeviceInfo, ShareModeConfig, StreamStartConfig};

pub fn list_output_devices() -> Result<Vec<OutputDeviceInfo>, String> {
    let host = cpal::default_host();
    let default_name = host.default_output_device().map(|d| d.to_string());

    let devices = host
        .output_devices()
        .map_err(|err| format!("Failed to list CPAL output devices: {err}"))?;

    let mut result = Vec::new();
    for (idx, device) in devices.enumerate() {
        let raw_name = device.to_string();
        let name = if raw_name.trim().is_empty() {
            format!("Audio Output #{idx}")
        } else {
            raw_name
        };
        let is_default = default_name.as_deref() == Some(name.as_str());
        let supported_rates = vec![48000, 44100];
        result.push(OutputDeviceInfo {
            id: name.clone(),
            name,
            is_default,
            supported_sample_rates: supported_rates,
            min_period_frames: Some(64),
            default_period_frames: Some(256),
            supports_exclusive: false,
        });
    }
    Ok(result)
}

pub fn start_stream(
    config: &StreamStartConfig,
    mut channels: StreamChannels,
) -> Result<ActiveAudioStream, String> {
    let host = cpal::default_host();
    let device = if let Some(target_id) = config.device_id.as_deref() {
        host.output_devices()
            .map_err(|err| format!("Failed to list CPAL devices: {err}"))?
            .find(|dev| dev.to_string() == target_id)
            .ok_or_else(|| format!("CPAL output device '{target_id}' not found"))?
    } else {
        host.default_output_device()
            .ok_or_else(|| "No default audio output device found".to_string())?
    };

    let raw_name = device.to_string();
    let device_name = if raw_name.trim().is_empty() {
        "CPAL Audio Output".to_string()
    } else {
        raw_name
    };
    let default_cfg = device
        .default_output_config()
        .map_err(|err| format!("Failed to query default CPAL output config: {err}"))?;

    let actual_sample_rate = config.sample_rate;
    let requested_buffer_frames = config.buffer_frames;
    let out_channels = default_cfg.channels().max(2);
    let stream_cfg = StreamConfig {
        channels: out_channels,
        sample_rate: actual_sample_rate,
        buffer_size: BufferSize::Fixed(requested_buffer_frames),
    };

    let telemetry = Arc::new(TelemetryAtomics::new(
        actual_sample_rate,
        requested_buffer_frames,
    ));
    let telemetry_cb = Arc::clone(&telemetry);
    let telemetry_err = Arc::clone(&telemetry);

    let mut engine = RealtimeAudioEngine::new(actual_sample_rate, 4096);
    engine.apply_command(crate::types::RealtimeCommand::SetMasterVolume {
        volume: channels.initial_master_volume,
    });
    if let Some(preset) = channels.initial_preset.take() {
        let _ = engine.swap_preset(preset);
    }

    let mut scratch_l = vec![0.0_f32; 4096];
    let mut scratch_r = vec![0.0_f32; 4096];
    let mut promoted = false;
    let ch_count = usize::from(out_channels);

    let data_fn = move |data: &mut [f32], _info: &cpal::OutputCallbackInfo| {
        if !promoted {
            let _ =
                promote_current_thread_to_real_time(requested_buffer_frames, actual_sample_rate);
            promoted = true;
        }
        let started = Instant::now();

        while let Ok(next_preset) = channels.preset_in_rx.pop() {
            if let Some(old) = engine.swap_preset(next_preset) {
                let _ = channels.preset_drop_tx.push(old);
            }
        }
        while let Ok(cmd) = channels.midi_cmd_rx.pop() {
            engine.apply_command(cmd);
        }
        while let Ok(cmd) = channels.ui_cmd_rx.pop() {
            engine.apply_command(cmd);
        }

        let frames = data.len() / ch_count;
        telemetry_cb
            .buffer_frames
            .store(frames as u32, Ordering::Relaxed);

        let mut offset = 0;
        while offset < frames {
            let n = (frames - offset).min(scratch_l.len());
            engine.render_block(&mut scratch_l[..n], &mut scratch_r[..n]);
            for i in 0..n {
                let base = (offset + i) * ch_count;
                data[base] = scratch_l[i];
                if ch_count > 1 {
                    data[base + 1] = scratch_r[i];
                }
                if ch_count > 2 {
                    data[base + 2..base + ch_count].fill(0.0);
                }
            }
            offset += n;
        }

        let elapsed_sec = started.elapsed().as_secs_f64();
        let budget_sec = (frames as f64) / f64::from(actual_sample_rate.max(1));
        let load_tenths = ((elapsed_sec / budget_sec.max(1e-6)) * 1000.0)
            .round()
            .clamp(0.0, 1000.0) as u32;
        telemetry_cb
            .cpu_load_tenths
            .store(load_tenths, Ordering::Relaxed);
        telemetry_cb
            .active_voices
            .store(engine.active_voice_count(), Ordering::Relaxed);
    };

    let err_fn = move |_err| {
        telemetry_err.underrun_count.fetch_add(1, Ordering::Relaxed);
    };

    let stream = device
        .build_output_stream(stream_cfg, data_fn, err_fn, None)
        .map_err(|err| {
            format!(
                "Failed to build CPAL output stream on '{device_name}' ({} Hz, {} frames): {err}",
                stream_cfg.sample_rate, requested_buffer_frames
            )
        })?;

    stream
        .play()
        .map_err(|err| format!("Failed to start CPAL stream: {err}"))?;
    telemetry.running.store(true, Ordering::Relaxed);

    let telemetry_stop = Arc::clone(&telemetry);
    let stop_fn = Box::new(move || {
        telemetry_stop.running.store(false, Ordering::Relaxed);
        drop(stream);
    });

    Ok(ActiveAudioStream::new(
        format!("CPAL ({device_name})"),
        ShareModeConfig::SharedLowLatency,
        telemetry,
        stop_fn,
    ))
}
