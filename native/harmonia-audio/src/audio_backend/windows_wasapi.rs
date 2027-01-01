use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::thread;
use std::time::Instant;

use audio_thread_priority::promote_current_thread_to_real_time;
use wasapi::{Device, DeviceEnumerator, Direction, SampleType, StreamMode, WaveFormat};

use crate::audio_backend::{ActiveAudioStream, StreamChannels, TelemetryAtomics};
use crate::engine::RealtimeAudioEngine;
use crate::types::{OutputDeviceInfo, ShareModeConfig, StreamStartConfig};

const HNS_PER_SEC: f64 = 10_000_000.0;

#[derive(Debug, Clone, Copy)]
enum NegotiatedSampleEncoding {
    F32,
    I32,
    I24In32,
    I24Packed,
    I16,
}

fn ensure_com_mta() {
    // Ignore RPC_E_CHANGED_MODE if COM is already initialized on this thread.
    let _ = wasapi::initialize_mta();
}

fn frames_to_hns(frames: u32, sample_rate: u32) -> i64 {
    let sr = f64::from(sample_rate.max(1));
    ((f64::from(frames) / sr) * HNS_PER_SEC).round() as i64
}

fn hns_to_frames(hns: i64, sample_rate: u32) -> u32 {
    if hns <= 0 {
        return 0;
    }
    let sr = f64::from(sample_rate.max(1));
    ((hns as f64 / HNS_PER_SEC) * sr).round().max(1.0) as u32
}

fn probe_device_rates(device: &Device) -> (Vec<u32>, Option<u32>, Option<u32>, bool) {
    let mut rates = Vec::new();
    let Ok(audio_client) = device.get_iaudioclient() else {
        return (vec![48000, 44100], None, None, false);
    };

    let (default_hns, min_hns) = audio_client
        .get_device_period()
        .unwrap_or((100_000, 30_000));
    let mut supports_exclusive = false;

    for &sr in &[48000_u32, 44100_u32] {
        let candidates = [
            WaveFormat::new(32, 32, &SampleType::Float, sr as usize, 2, None),
            WaveFormat::new(32, 24, &SampleType::Int, sr as usize, 2, None),
            WaveFormat::new(32, 32, &SampleType::Int, sr as usize, 2, None),
            WaveFormat::new(24, 24, &SampleType::Int, sr as usize, 2, None),
            WaveFormat::new(16, 16, &SampleType::Int, sr as usize, 2, None),
        ];
        let mut supported = false;
        for fmt in &candidates {
            if audio_client.is_supported_exclusive_with_quirks(fmt).is_ok() {
                supported = true;
                supports_exclusive = true;
                break;
            }
        }
        if supported {
            rates.push(sr);
        }
    }

    let mix_rate = audio_client
        .get_mixformat()
        .map(|f| f.get_samplespersec())
        .unwrap_or(48000);
    if rates.is_empty() {
        rates.push(mix_rate);
    }

    let min_frames = Some(hns_to_frames(min_hns, mix_rate));
    let default_frames = Some(hns_to_frames(default_hns, mix_rate));
    (rates, min_frames, default_frames, supports_exclusive)
}

pub fn list_output_devices() -> Result<Vec<OutputDeviceInfo>, String> {
    ensure_com_mta();
    let enumerator = DeviceEnumerator::new()
        .map_err(|err| format!("Failed to create WASAPI DeviceEnumerator: {err}"))?;

    let default_id = enumerator
        .get_default_device(&Direction::Render)
        .ok()
        .and_then(|dev| dev.get_id().ok());

    let collection = enumerator
        .get_device_collection(&Direction::Render)
        .map_err(|err| format!("Failed to enumerate WASAPI render devices: {err}"))?;

    let count = collection
        .get_nbr_devices()
        .map_err(|err| format!("Failed to read WASAPI device count: {err}"))?;

    let mut devices = Vec::new();
    for idx in 0..count {
        let Ok(device) = collection.get_device_at_index(idx) else {
            continue;
        };
        let Ok(id) = device.get_id() else {
            continue;
        };
        let name = device
            .get_friendlyname()
            .unwrap_or_else(|_| format!("WASAPI Output #{idx}"));
        let is_default = default_id.as_deref() == Some(id.as_str());
        let (supported_sample_rates, min_period_frames, default_period_frames, supports_exclusive) =
            probe_device_rates(&device);

        devices.push(OutputDeviceInfo {
            id,
            name,
            is_default,
            supported_sample_rates,
            min_period_frames,
            default_period_frames,
            supports_exclusive,
        });
    }

    Ok(devices)
}

fn find_device(device_id: Option<&str>) -> Result<Device, String> {
    let enumerator = DeviceEnumerator::new()
        .map_err(|err| format!("Failed to create WASAPI DeviceEnumerator: {err}"))?;
    if let Some(target_id) = device_id {
        let collection = enumerator
            .get_device_collection(&Direction::Render)
            .map_err(|err| format!("Failed to enumerate WASAPI render devices: {err}"))?;
        let count = collection
            .get_nbr_devices()
            .map_err(|err| format!("Failed to count WASAPI devices: {err}"))?;
        for idx in 0..count {
            if let Ok(dev) = collection.get_device_at_index(idx) {
                if dev.get_id().ok().as_deref() == Some(target_id) {
                    return Ok(dev);
                }
            }
        }
        return Err(format!(
            "Requested WASAPI output device '{target_id}' was not found"
        ));
    }
    enumerator
        .get_default_device(&Direction::Render)
        .map_err(|err| format!("Failed to get default WASAPI output device: {err}"))
}

fn classify_wave_format(fmt: &WaveFormat) -> Result<NegotiatedSampleEncoding, String> {
    let bits = fmt.get_bitspersample();
    let valid_bits = fmt.get_validbitspersample();
    match fmt.get_subformat() {
        Ok(SampleType::Float) if bits == 32 => Ok(NegotiatedSampleEncoding::F32),
        Ok(SampleType::Int) if bits == 32 && valid_bits == 24 => {
            Ok(NegotiatedSampleEncoding::I24In32)
        }
        Ok(SampleType::Int) if bits == 32 => Ok(NegotiatedSampleEncoding::I32),
        Ok(SampleType::Int) if bits == 24 => Ok(NegotiatedSampleEncoding::I24Packed),
        Ok(SampleType::Int) if bits == 16 => Ok(NegotiatedSampleEncoding::I16),
        other => Err(format!(
            "Unsupported WASAPI sample format: {other:?} ({bits} bits, valid {valid_bits})"
        )),
    }
}

fn negotiate_exclusive_format(
    audio_client: &wasapi::AudioClient,
    requested_sample_rate: u32,
) -> Result<(WaveFormat, NegotiatedSampleEncoding), String> {
    // Try requested sample rate first, then device mix-format rate / alternate standard rate
    // (e.g. Yamaha P-Series USB Audio requires 44100 Hz 24-bit packed PCM in Exclusive mode).
    let mut rate_order = vec![requested_sample_rate];
    if let Ok(mix_fmt) = audio_client.get_mixformat() {
        let mix_sr = mix_fmt.get_samplespersec();
        if !rate_order.contains(&mix_sr) {
            rate_order.push(mix_sr);
        }
    }
    for fallback_sr in [48000_u32, 44100_u32] {
        if !rate_order.contains(&fallback_sr) {
            rate_order.push(fallback_sr);
        }
    }

    for sr in rate_order {
        let candidates = [
            WaveFormat::new(32, 32, &SampleType::Float, sr as usize, 2, None),
            WaveFormat::new(32, 24, &SampleType::Int, sr as usize, 2, None),
            WaveFormat::new(32, 32, &SampleType::Int, sr as usize, 2, None),
            WaveFormat::new(24, 24, &SampleType::Int, sr as usize, 2, None),
            WaveFormat::new(16, 16, &SampleType::Int, sr as usize, 2, None),
        ];

        for candidate in &candidates {
            if let Ok(supported_fmt) = audio_client.is_supported_exclusive_with_quirks(candidate) {
                if supported_fmt.get_nchannels() == 2 {
                    if let Ok(enc) = classify_wave_format(&supported_fmt) {
                        return Ok((supported_fmt, enc));
                    }
                }
            }
        }
    }

    Err(format!(
        "Device rejected all stereo WASAPI Exclusive formats (requested {requested_sample_rate} Hz; try Shared Low-Latency mode)"
    ))
}

fn encode_stereo_to_bytes(
    left: &[f32],
    right: &[f32],
    channels: usize,
    encoding: NegotiatedSampleEncoding,
    out_bytes: &mut Vec<u8>,
) {
    out_bytes.clear();
    let frames = left.len().min(right.len());
    let ch_count = channels.max(2);
    for idx in 0..frames {
        let l = left[idx].clamp(-1.0, 1.0);
        let r = right[idx].clamp(-1.0, 1.0);
        for ch in 0..ch_count {
            let sample = match ch {
                0 => l,
                1 => r,
                _ => 0.0,
            };
            match encoding {
                NegotiatedSampleEncoding::F32 => {
                    out_bytes.extend_from_slice(&sample.to_le_bytes());
                }
                NegotiatedSampleEncoding::I32 => {
                    let v = (f64::from(sample) * f64::from(i32::MAX)).round() as i32;
                    out_bytes.extend_from_slice(&v.to_le_bytes());
                }
                NegotiatedSampleEncoding::I24In32 => {
                    // 24-bit signed value left-aligned in 32-bit container
                    let v24 = (f64::from(sample) * 8_388_607.0).round() as i32;
                    let v32 = v24 << 8;
                    out_bytes.extend_from_slice(&v32.to_le_bytes());
                }
                NegotiatedSampleEncoding::I24Packed => {
                    // Packed 24-bit signed little-endian PCM (3 bytes per sample, e.g. Yamaha USB Audio)
                    let v24 = (f64::from(sample) * 8_388_607.0).round() as i32;
                    let bytes = v24.to_le_bytes();
                    out_bytes.extend_from_slice(&bytes[0..3]);
                }
                NegotiatedSampleEncoding::I16 => {
                    let v = (f64::from(sample) * f64::from(i16::MAX)).round() as i16;
                    out_bytes.extend_from_slice(&v.to_le_bytes());
                }
            }
        }
    }
}

fn open_exclusive_client(
    device: &Device,
    friendly_name: &str,
    requested_sample_rate: u32,
    requested_period_hns: i64,
) -> Result<
    (
        wasapi::AudioClient,
        wasapi::AudioRenderClient,
        wasapi::Handle,
        WaveFormat,
        NegotiatedSampleEncoding,
        u32,
    ),
    String,
> {
    let mut audio_client = device
        .get_iaudioclient()
        .map_err(|err| format!("Failed to open WASAPI AudioClient: {err}"))?;
    let (wave_format, encoding) = negotiate_exclusive_format(&audio_client, requested_sample_rate)?;
    let stream_mode = StreamMode::EventsExclusive {
        period_hns: requested_period_hns,
    };
    audio_client
        .initialize_client(&wave_format, &Direction::Render, &stream_mode)
        .map_err(|err| format!("WASAPI Exclusive init failed on '{friendly_name}': {err}"))?;
    let buffer_frames = audio_client
        .get_buffer_size()
        .map_err(|err| format!("Failed to read WASAPI buffer frame count: {err}"))?;
    let event_handle = audio_client
        .set_get_eventhandle()
        .map_err(|err| format!("Failed to attach WASAPI event handle: {err}"))?;
    let render_client = audio_client
        .get_audiorenderclient()
        .map_err(|err| format!("Failed to acquire WASAPI AudioRenderClient: {err}"))?;
    Ok((
        audio_client,
        render_client,
        event_handle,
        wave_format,
        encoding,
        buffer_frames,
    ))
}

/// Some USB audio drivers (notably Yamaha Steinberg USB Audio) accept a 3 ms exclusive buffer
/// in `Initialize()` while still firing the hardware event only every 10 ms (`default_hns`),
/// causing severe 70% gap/buzzsaw distortion. This quick silent probe measures actual event
/// cadence and detects period mismatch so we can cleanly fall back to `default_hns`.
fn exclusive_cadence_matches_buffer(
    audio_client: &wasapi::AudioClient,
    render_client: &wasapi::AudioRenderClient,
    event_handle: &wasapi::Handle,
    buffer_frames: u32,
    sample_rate: u32,
    bytes_per_frame: usize,
) -> bool {
    let expected_ms = (f64::from(buffer_frames) / f64::from(sample_rate.max(1))) * 1000.0;
    let silence = vec![0_u8; buffer_frames as usize * bytes_per_frame];
    let mut sum_dt_ms = 0.0_f64;
    let mut samples = 0_u32;
    let mut prev = Instant::now();

    for iter in 0..6_u32 {
        if event_handle.wait_for_event(100).is_err() {
            return false;
        }
        let dt_ms = prev.elapsed().as_secs_f64() * 1000.0;
        prev = Instant::now();
        let avail = audio_client
            .get_available_space_in_frames()
            .unwrap_or(buffer_frames)
            .min(buffer_frames) as usize;
        if avail > 0 {
            let byte_len = avail * bytes_per_frame;
            let _ = render_client.write_to_device(avail, &silence[..byte_len], None);
        }
        if iter >= 2 {
            sum_dt_ms += dt_ms;
            samples += 1;
        }
    }

    if samples == 0 {
        return true;
    }
    let avg_dt_ms = sum_dt_ms / f64::from(samples);
    avg_dt_ms <= expected_ms * 1.45
}

pub fn start_stream(
    config: &StreamStartConfig,
    mut channels: StreamChannels,
) -> Result<ActiveAudioStream, String> {
    let config_clone = config.clone();
    let stop_flag = Arc::new(AtomicBool::new(false));
    let stop_flag_thread = Arc::clone(&stop_flag);
    let telemetry = Arc::new(TelemetryAtomics::new(
        config.sample_rate,
        config.buffer_frames,
    ));
    let telemetry_thread = Arc::clone(&telemetry);

    let (ready_tx, ready_rx) = mpsc::sync_channel::<Result<(String, ShareModeConfig), String>>(1);

    let join_handle = thread::Builder::new()
        .name("harmonia-wasapi-audio".to_string())
        .spawn(move || {
            ensure_com_mta();

            let init_result = (|| -> Result<_, String> {
                let device = find_device(config_clone.device_id.as_deref())?;
                let friendly_name = device
                    .get_friendlyname()
                    .unwrap_or_else(|_| "WASAPI Output".to_string());
                let probe_client = device
                    .get_iaudioclient()
                    .map_err(|err| format!("Failed to open WASAPI AudioClient: {err}"))?;
                let (default_hns, min_hns) = probe_client
                    .get_device_period()
                    .unwrap_or((100_000, 30_000));
                drop(probe_client);

                match config_clone.share_mode {
                    ShareModeConfig::Exclusive => {
                        let req_hns =
                            frames_to_hns(config_clone.buffer_frames, config_clone.sample_rate)
                                .max(min_hns);
                        let (
                            mut audio_client,
                            mut render_client,
                            mut event_handle,
                            mut wave_format,
                            mut encoding,
                            mut buffer_frames,
                        ) = open_exclusive_client(
                            &device,
                            &friendly_name,
                            config_clone.sample_rate,
                            req_hns,
                        )?;

                        let mut bytes_per_frame = wave_format.get_blockalign() as usize;
                        let silence = vec![0_u8; buffer_frames as usize * bytes_per_frame];
                        render_client
                            .write_to_device(buffer_frames as usize, &silence, None)
                            .map_err(|err| format!("Initial WASAPI buffer write failed: {err}"))?;
                        audio_client
                            .start_stream()
                            .map_err(|err| format!("Failed to start WASAPI stream: {err}"))?;

                        if req_hns < default_hns
                            && !exclusive_cadence_matches_buffer(
                                &audio_client,
                                &render_client,
                                &event_handle,
                                buffer_frames,
                                wave_format.get_samplespersec(),
                                bytes_per_frame,
                            )
                        {
                            let _ = audio_client.stop_stream();
                            drop(render_client);
                            drop(event_handle);
                            drop(audio_client);

                            let reopened = open_exclusive_client(
                                &device,
                                &friendly_name,
                                config_clone.sample_rate,
                                default_hns,
                            )?;
                            audio_client = reopened.0;
                            render_client = reopened.1;
                            event_handle = reopened.2;
                            wave_format = reopened.3;
                            encoding = reopened.4;
                            buffer_frames = reopened.5;
                            bytes_per_frame = wave_format.get_blockalign() as usize;

                            let fallback_silence =
                                vec![0_u8; buffer_frames as usize * bytes_per_frame];
                            render_client
                                .write_to_device(buffer_frames as usize, &fallback_silence, None)
                                .map_err(|err| {
                                    format!("Initial WASAPI fallback buffer write failed: {err}")
                                })?;
                            audio_client.start_stream().map_err(|err| {
                                format!("Failed to restart WASAPI stream at default period: {err}")
                            })?;
                        }

                        Ok((
                            audio_client,
                            render_client,
                            event_handle,
                            wave_format.get_samplespersec(),
                            usize::from(wave_format.get_nchannels()).max(2),
                            buffer_frames,
                            bytes_per_frame,
                            encoding,
                            ShareModeConfig::Exclusive,
                            format!("WASAPI Exclusive ({friendly_name})"),
                        ))
                    }
                    ShareModeConfig::SharedLowLatency => {
                        let mut audio_client = device
                            .get_iaudioclient()
                            .map_err(|err| format!("Failed to open WASAPI AudioClient: {err}"))?;
                        let mix_fmt = audio_client
                            .get_mixformat()
                            .map_err(|err| format!("Failed to query WASAPI mix format: {err}"))?;
                        let target_fmt = WaveFormat::new(
                            32,
                            32,
                            &SampleType::Float,
                            mix_fmt.get_samplespersec() as usize,
                            mix_fmt.get_nchannels() as usize,
                            None,
                        );
                        let enc = classify_wave_format(&target_fmt)?;
                        let req_hns = frames_to_hns(
                            config_clone.buffer_frames,
                            target_fmt.get_samplespersec(),
                        )
                        .max(min_hns)
                        .min(default_hns.max(min_hns));
                        let stream_mode = StreamMode::EventsShared {
                            autoconvert: true,
                            buffer_duration_hns: req_hns,
                        };
                        audio_client
                            .initialize_client(&target_fmt, &Direction::Render, &stream_mode)
                            .map_err(|err| {
                                format!("WASAPI Shared init failed on '{friendly_name}': {err}")
                            })?;

                        let actual_sample_rate = target_fmt.get_samplespersec();
                        let actual_channels = usize::from(target_fmt.get_nchannels()).max(2);
                        let buffer_frames = audio_client.get_buffer_size().map_err(|err| {
                            format!("Failed to read WASAPI buffer frame count: {err}")
                        })?;
                        let bytes_per_frame = target_fmt.get_blockalign() as usize;
                        let event_handle = audio_client.set_get_eventhandle().map_err(|err| {
                            format!("Failed to attach WASAPI event handle: {err}")
                        })?;
                        let render_client =
                            audio_client.get_audiorenderclient().map_err(|err| {
                                format!("Failed to acquire WASAPI AudioRenderClient: {err}")
                            })?;

                        let silence = vec![0_u8; buffer_frames as usize * bytes_per_frame];
                        render_client
                            .write_to_device(buffer_frames as usize, &silence, None)
                            .map_err(|err| format!("Initial WASAPI buffer write failed: {err}"))?;
                        audio_client
                            .start_stream()
                            .map_err(|err| format!("Failed to start WASAPI stream: {err}"))?;

                        Ok((
                            audio_client,
                            render_client,
                            event_handle,
                            actual_sample_rate,
                            actual_channels,
                            buffer_frames,
                            bytes_per_frame,
                            enc,
                            ShareModeConfig::SharedLowLatency,
                            format!("WASAPI Shared ({friendly_name})"),
                        ))
                    }
                }
            })();

            let (
                audio_client,
                render_client,
                event_handle,
                actual_sample_rate,
                actual_channels,
                buffer_frames,
                bytes_per_frame,
                encoding,
                actual_share_mode,
                driver_label,
            ) = match init_result {
                Ok(v) => v,
                Err(err) => {
                    let _ = ready_tx.send(Err(err));
                    return;
                }
            };

            // Elevate thread priority to Windows MMCSS "Pro Audio" for glitch-free low latency.
            let _priority_guard =
                promote_current_thread_to_real_time(buffer_frames, actual_sample_rate);

            let mut engine = RealtimeAudioEngine::new(actual_sample_rate, buffer_frames as usize);
            engine.apply_command(crate::types::RealtimeCommand::SetMasterVolume {
                volume: channels.initial_master_volume,
            });
            if let Some(preset) = channels.initial_preset.take() {
                let _ = engine.swap_preset(preset);
            }

            let mut left = vec![0.0_f32; buffer_frames as usize];
            let mut right = vec![0.0_f32; buffer_frames as usize];
            let mut raw_bytes = vec![0_u8; buffer_frames as usize * bytes_per_frame];

            telemetry_thread
                .sample_rate
                .store(actual_sample_rate, Ordering::Relaxed);
            telemetry_thread
                .buffer_frames
                .store(buffer_frames, Ordering::Relaxed);
            telemetry_thread.running.store(true, Ordering::Relaxed);

            let _ = ready_tx.send(Ok((driver_label, actual_share_mode)));

            let is_exclusive = actual_share_mode == ShareModeConfig::Exclusive;

            while !stop_flag_thread.load(Ordering::Relaxed) {
                if event_handle.wait_for_event(200).is_err() {
                    if stop_flag_thread.load(Ordering::Relaxed) {
                        break;
                    }
                    telemetry_thread
                        .underrun_count
                        .fetch_add(1, Ordering::Relaxed);
                    continue;
                }
                if stop_flag_thread.load(Ordering::Relaxed) {
                    break;
                }

                let callback_start = Instant::now();

                // 1. Drain preset swaps without dropping old preset on the audio thread
                while let Ok(next_preset) = channels.preset_in_rx.pop() {
                    if let Some(old) = engine.swap_preset(next_preset) {
                        let _ = channels.preset_drop_tx.push(old);
                    }
                }
                // 2. Drain lock-free MIDI events FIRST (highest priority, direct from midir)
                while let Ok(cmd) = channels.midi_cmd_rx.pop() {
                    engine.apply_command(cmd);
                }
                // 3. Drain renderer / playback commands
                while let Ok(cmd) = channels.ui_cmd_rx.pop() {
                    engine.apply_command(cmd);
                }

                let frames_to_write = if is_exclusive {
                    buffer_frames as usize
                } else {
                    let padding = audio_client.get_current_padding().unwrap_or(0);
                    buffer_frames.saturating_sub(padding) as usize
                };

                if frames_to_write == 0 {
                    continue;
                }

                let n = frames_to_write.min(left.len());
                engine.render_block(&mut left[..n], &mut right[..n]);
                encode_stereo_to_bytes(
                    &left[..n],
                    &right[..n],
                    actual_channels,
                    encoding,
                    &mut raw_bytes,
                );

                if render_client.write_to_device(n, &raw_bytes, None).is_err() {
                    telemetry_thread
                        .underrun_count
                        .fetch_add(1, Ordering::Relaxed);
                }

                let elapsed_sec = callback_start.elapsed().as_secs_f64();
                let budget_sec = (n as f64) / f64::from(actual_sample_rate.max(1));
                let load_tenths = ((elapsed_sec / budget_sec.max(1e-6)) * 1000.0)
                    .round()
                    .clamp(0.0, 1000.0) as u32;
                telemetry_thread
                    .cpu_load_tenths
                    .store(load_tenths, Ordering::Relaxed);
                telemetry_thread
                    .active_voices
                    .store(engine.active_voice_count(), Ordering::Relaxed);
            }

            let _ = audio_client.stop_stream();
            telemetry_thread.running.store(false, Ordering::Relaxed);
        })
        .map_err(|err| format!("Failed to spawn WASAPI audio thread: {err}"))?;

    let (driver_name, actual_share_mode) = ready_rx
        .recv()
        .map_err(|_| "WASAPI audio thread terminated unexpectedly during init".to_string())??;

    let stop_fn = Box::new(move || {
        stop_flag.store(true, Ordering::Relaxed);
        let _ = join_handle.join();
    });

    Ok(ActiveAudioStream::new(
        driver_name,
        actual_share_mode,
        telemetry,
        stop_fn,
    ))
}
