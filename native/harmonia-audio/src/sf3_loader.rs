use std::fs::File;
use std::io::{Cursor, Read};
use std::path::Path;
use std::sync::Arc;

use lewton::inside_ogg::OggStreamReader;
use rustysynth::SoundFont;

const SHDR_RECORD_SIZE: usize = 46;
const SF3_VORBIS_FLAG: u16 = 0x0010;
const SF2_POST_SAMPLE_PADDING: usize = 46;
const INST_RECORD_SIZE: usize = 22;
const BAG_RECORD_SIZE: usize = 4;
const GEN_RECORD_SIZE: usize = 4;
const MOD_RECORD_SIZE: usize = 10;
const GEN_INITIAL_FILTER_FC: u16 = 8;
const GEN_INITIAL_FILTER_Q: u16 = 9;
const GEN_MOD_ENV_TO_FILTER_FC: u16 = 11;
const GEN_INSTRUMENT: u16 = 41;
const MIN_COMPENSATED_FILTER_FC_CENTS: i32 = 8800;
const MAX_SF2_FILTER_FC_CENTS: i32 = 13500;

#[derive(Debug)]
struct RiffChunk<'a> {
    id: [u8; 4],
    data: &'a [u8],
}

fn read_u16_le(bytes: &[u8], offset: usize) -> Result<u16, String> {
    let slice = bytes
        .get(offset..offset + 2)
        .ok_or_else(|| format!("Unexpected EOF reading u16 at offset {offset}"))?;
    Ok(u16::from_le_bytes([slice[0], slice[1]]))
}

fn read_u32_le(bytes: &[u8], offset: usize) -> Result<u32, String> {
    let slice = bytes
        .get(offset..offset + 4)
        .ok_or_else(|| format!("Unexpected EOF reading u32 at offset {offset}"))?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn parse_subchunks(mut slice: &[u8]) -> Result<Vec<RiffChunk<'_>>, String> {
    let mut chunks = Vec::new();
    while slice.len() >= 8 {
        let id = [slice[0], slice[1], slice[2], slice[3]];
        let size = read_u32_le(slice, 4)? as usize;
        let payload_start: usize = 8;
        let payload_end = payload_start
            .checked_add(size)
            .ok_or_else(|| "Chunk size overflow".to_string())?;
        if payload_end > slice.len() {
            return Err(format!(
                "Truncated RIFF chunk {:?} (declared {} B, available {} B)",
                std::str::from_utf8(&id).unwrap_or("????"),
                size,
                slice.len() - payload_start
            ));
        }
        chunks.push(RiffChunk {
            id,
            data: &slice[payload_start..payload_end],
        });
        let padded_end = payload_end + (size & 1);
        slice = if padded_end <= slice.len() {
            &slice[padded_end..]
        } else {
            &[]
        };
    }
    Ok(chunks)
}

fn write_chunk(out: &mut Vec<u8>, id: &[u8; 4], payload: &[u8]) {
    out.extend_from_slice(id);
    out.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    out.extend_from_slice(payload);
    if payload.len() & 1 == 1 {
        out.push(0);
    }
}

fn write_list(out: &mut Vec<u8>, list_type: &[u8; 4], body: &[u8]) {
    out.extend_from_slice(b"LIST");
    let total_size = (4 + body.len()) as u32;
    out.extend_from_slice(&total_size.to_le_bytes());
    out.extend_from_slice(list_type);
    out.extend_from_slice(body);
    if body.len() & 1 == 1 {
        out.push(0);
    }
}

fn decode_ogg_vorbis_mono_i16(ogg_bytes: &[u8]) -> Result<Vec<i16>, String> {
    let cursor = Cursor::new(ogg_bytes);
    let mut reader = OggStreamReader::new(cursor)
        .map_err(|err| format!("Failed to parse SF3 Ogg Vorbis header: {err:?}"))?;
    let channels = usize::from(reader.ident_hdr.audio_channels.max(1));
    let mut pcm = Vec::new();
    while let Some(packet) = reader
        .read_dec_packet_itl()
        .map_err(|err| format!("Failed to decode SF3 Ogg Vorbis packet: {err:?}"))?
    {
        if channels == 1 {
            pcm.extend_from_slice(&packet);
        } else {
            for frame in packet.chunks(channels) {
                if let Some(&sample) = frame.first() {
                    pcm.push(sample);
                }
            }
        }
    }
    Ok(pcm)
}

fn has_sf3_compressed_samples(shdr_data: &[u8]) -> Result<bool, String> {
    if !shdr_data.len().is_multiple_of(SHDR_RECORD_SIZE) {
        return Err(format!(
            "Invalid shdr chunk size: {} is not a multiple of {SHDR_RECORD_SIZE}",
            shdr_data.len()
        ));
    }
    let count = shdr_data.len() / SHDR_RECORD_SIZE;
    if count == 0 {
        return Ok(false);
    }
    // Last shdr entry is EOS sentinel.
    for index in 0..count.saturating_sub(1) {
        let base = index * SHDR_RECORD_SIZE;
        let sample_type = read_u16_le(shdr_data, base + 44)?;
        if (sample_type & SF3_VORBIS_FLAG) != 0 {
            return Ok(true);
        }
    }
    Ok(false)
}

struct ModulatorCompensation {
    patched_igen: Option<Vec<u8>>,
    patched_pgen: Option<Vec<u8>>,
}

/// RustySynth does not evaluate SF2 `imod` (instrument) or `pmod` (preset) modulators.
/// SoundFonts such as `Piano.SF2` and `MuseScore_General.sf3` set `initialFilterFc` very low
/// (20-300 Hz) and rely on positive velocity/key -> filter modulators in `imod` or `pmod` to open
/// the low-pass filter, plus negative `pmod` on `initialFilterQ` to cancel default resonance.
/// Without compensation, notes sound heavily muffled and quiet. This pass bakes ignored positive
/// filter-opening modulators into `initialFilterFc` and clears negated `initialFilterQ` boosts.
fn compensate_ignored_filter_modulators(pdta_chunks: &[RiffChunk<'_>]) -> ModulatorCompensation {
    let mut result = ModulatorCompensation {
        patched_igen: None,
        patched_pgen: None,
    };

    let Some(inst) = pdta_chunks
        .iter()
        .find(|c| &c.id == b"inst")
        .map(|c| c.data)
    else {
        return result;
    };
    let Some(ibag) = pdta_chunks
        .iter()
        .find(|c| &c.id == b"ibag")
        .map(|c| c.data)
    else {
        return result;
    };
    let Some(igen) = pdta_chunks
        .iter()
        .find(|c| &c.id == b"igen")
        .map(|c| c.data)
    else {
        return result;
    };
    let Some(imod) = pdta_chunks
        .iter()
        .find(|c| &c.id == b"imod")
        .map(|c| c.data)
    else {
        return result;
    };

    if !inst.len().is_multiple_of(INST_RECORD_SIZE)
        || !ibag.len().is_multiple_of(BAG_RECORD_SIZE)
        || !igen.len().is_multiple_of(GEN_RECORD_SIZE)
        || !imod.len().is_multiple_of(MOD_RECORD_SIZE)
    {
        return result;
    }

    let inst_count = (inst.len() / INST_RECORD_SIZE).saturating_sub(1);
    let mut pmod_opening_by_inst = vec![0_i32; inst_count];

    if let (Some(pbag), Some(pgen), Some(pmod)) = (
        pdta_chunks
            .iter()
            .find(|c| &c.id == b"pbag")
            .map(|c| c.data),
        pdta_chunks
            .iter()
            .find(|c| &c.id == b"pgen")
            .map(|c| c.data),
        pdta_chunks
            .iter()
            .find(|c| &c.id == b"pmod")
            .map(|c| c.data),
    ) {
        if pbag.len().is_multiple_of(BAG_RECORD_SIZE)
            && pgen.len().is_multiple_of(GEN_RECORD_SIZE)
            && pmod.len().is_multiple_of(MOD_RECORD_SIZE)
        {
            let pzone_count = (pbag.len() / BAG_RECORD_SIZE).saturating_sub(1);
            let pgen_count = pgen.len() / GEN_RECORD_SIZE;
            let pmod_count = pmod.len() / MOD_RECORD_SIZE;
            let mut patched_pgen = pgen.to_vec();
            let mut pgen_modified = false;

            for z in 0..pzone_count {
                let (Ok(g_start), Ok(g_end), Ok(m_start), Ok(m_end)) = (
                    read_u16_le(pbag, z * BAG_RECORD_SIZE).map(usize::from),
                    read_u16_le(pbag, (z + 1) * BAG_RECORD_SIZE).map(usize::from),
                    read_u16_le(pbag, z * BAG_RECORD_SIZE + 2).map(usize::from),
                    read_u16_le(pbag, (z + 1) * BAG_RECORD_SIZE + 2).map(usize::from),
                ) else {
                    continue;
                };
                if g_end > pgen_count || m_end > pmod_count || g_start > g_end || m_start > m_end {
                    continue;
                }

                let mut zone_fc_opening = 0_i32;
                let mut has_negative_q_mod = false;
                for m in m_start..m_end {
                    let m_off = m * MOD_RECORD_SIZE;
                    let Ok(dst) = read_u16_le(pmod, m_off + 2) else {
                        continue;
                    };
                    let amt = i16::from_le_bytes([pmod[m_off + 4], pmod[m_off + 5]]);
                    if (dst == GEN_INITIAL_FILTER_FC || dst == GEN_MOD_ENV_TO_FILTER_FC) && amt > 0
                    {
                        zone_fc_opening = zone_fc_opening.saturating_add(i32::from(amt));
                    } else if dst == GEN_INITIAL_FILTER_Q && amt < 0 {
                        has_negative_q_mod = true;
                    }
                }

                let mut linked_inst: Option<usize> = None;
                for g in g_start..g_end {
                    let g_off = g * GEN_RECORD_SIZE;
                    let Ok(op) = read_u16_le(&patched_pgen, g_off) else {
                        continue;
                    };
                    if op == GEN_INSTRUMENT {
                        if let Ok(idx) = read_u16_le(&patched_pgen, g_off + 2).map(usize::from) {
                            linked_inst = Some(idx);
                        }
                    } else if op == GEN_INITIAL_FILTER_Q && has_negative_q_mod {
                        patched_pgen[g_off + 2..g_off + 4].copy_from_slice(&0_i16.to_le_bytes());
                        pgen_modified = true;
                    }
                }

                if let Some(inst_idx) = linked_inst {
                    if inst_idx < pmod_opening_by_inst.len()
                        && zone_fc_opening > pmod_opening_by_inst[inst_idx]
                    {
                        pmod_opening_by_inst[inst_idx] = zone_fc_opening;
                    }
                }
            }

            if pgen_modified {
                result.patched_pgen = Some(patched_pgen);
            }
        }
    }

    let izone_count = (ibag.len() / BAG_RECORD_SIZE).saturating_sub(1);
    let igen_count = igen.len() / GEN_RECORD_SIZE;
    let imod_count = imod.len() / MOD_RECORD_SIZE;
    if izone_count == 0 {
        return result;
    }

    let mut zone_owner_inst = vec![0_usize; izone_count];
    for inst_idx in 0..inst_count {
        let (Ok(start), Ok(end)) = (
            read_u16_le(inst, inst_idx * INST_RECORD_SIZE + 20).map(usize::from),
            read_u16_le(inst, (inst_idx + 1) * INST_RECORD_SIZE + 20).map(usize::from),
        ) else {
            continue;
        };
        let clamped_end = end.min(izone_count);
        for owner in zone_owner_inst.iter_mut().take(clamped_end).skip(start) {
            *owner = inst_idx;
        }
    }

    let mut patched_igen = igen.to_vec();
    let mut igen_modified = false;

    for (zone, &owner_inst) in zone_owner_inst.iter().enumerate() {
        let (Ok(g_start), Ok(g_end), Ok(m_start), Ok(m_end)) = (
            read_u16_le(ibag, zone * BAG_RECORD_SIZE).map(usize::from),
            read_u16_le(ibag, (zone + 1) * BAG_RECORD_SIZE).map(usize::from),
            read_u16_le(ibag, zone * BAG_RECORD_SIZE + 2).map(usize::from),
            read_u16_le(ibag, (zone + 1) * BAG_RECORD_SIZE + 2).map(usize::from),
        ) else {
            continue;
        };
        if g_end > igen_count || m_end > imod_count || g_start >= g_end || m_start > m_end {
            continue;
        }

        let mut positive_filter_mod_cents: i32 =
            pmod_opening_by_inst.get(owner_inst).copied().unwrap_or(0);

        for m in m_start..m_end {
            let m_off = m * MOD_RECORD_SIZE;
            let Ok(dst) = read_u16_le(imod, m_off + 2) else {
                continue;
            };
            let amt = i16::from_le_bytes([imod[m_off + 4], imod[m_off + 5]]);
            if (dst == GEN_INITIAL_FILTER_FC || dst == GEN_MOD_ENV_TO_FILTER_FC) && amt > 0 {
                positive_filter_mod_cents =
                    positive_filter_mod_cents.saturating_add(i32::from(amt));
            }
        }

        if positive_filter_mod_cents <= 0 {
            continue;
        }

        for g in g_start..g_end {
            let g_off = g * GEN_RECORD_SIZE;
            let Ok(op) = read_u16_le(&patched_igen, g_off) else {
                continue;
            };
            if op == GEN_INITIAL_FILTER_FC {
                let raw_fc = i16::from_le_bytes([patched_igen[g_off + 2], patched_igen[g_off + 3]]);
                if i32::from(raw_fc) < MAX_SF2_FILTER_FC_CENTS {
                    let lifted = (i32::from(raw_fc) + positive_filter_mod_cents)
                        .clamp(MIN_COMPENSATED_FILTER_FC_CENTS, MAX_SF2_FILTER_FC_CENTS)
                        as i16;
                    if lifted > raw_fc {
                        patched_igen[g_off + 2..g_off + 4].copy_from_slice(&lifted.to_le_bytes());
                        igen_modified = true;
                    }
                }
            }
        }
    }

    if igen_modified {
        result.patched_igen = Some(patched_igen);
    }
    result
}

/// Converts a SoundFont 3 (.sf3) byte slice with Ogg Vorbis samples into a standard
/// uncompressed SoundFont 2 (.sf2) byte buffer that `rustysynth` can load directly,
/// and compensates for SF2 `imod`/`pmod` filter-opening modulators ignored by `rustysynth`.
/// Returns `Ok(None)` if the input needs neither SF3 decoding nor modulator patching.
pub fn convert_sf3_to_sf2_if_needed(raw: &[u8]) -> Result<Option<Vec<u8>>, String> {
    if raw.len() < 12 || &raw[0..4] != b"RIFF" || &raw[8..12] != b"sfbk" {
        return Err("File is not a valid RIFF/sfbk SoundFont".to_string());
    }

    let declared_size = read_u32_le(raw, 4)? as usize;
    let riff_end = (8 + declared_size).min(raw.len());
    let top_chunks = parse_subchunks(&raw[12..riff_end])?;

    let mut info_body: Option<&[u8]> = None;
    let mut sdta_body: Option<&[u8]> = None;
    let mut pdta_body: Option<&[u8]> = None;

    for chunk in &top_chunks {
        if &chunk.id != b"LIST" || chunk.data.len() < 4 {
            continue;
        }
        let list_id = &chunk.data[0..4];
        let body = &chunk.data[4..];
        match list_id {
            b"INFO" => info_body = Some(body),
            b"sdta" => sdta_body = Some(body),
            b"pdta" => pdta_body = Some(body),
            _ => {}
        }
    }

    let info_bytes = info_body.ok_or_else(|| "SoundFont missing LIST/INFO".to_string())?;
    let sdta_bytes = sdta_body.ok_or_else(|| "SoundFont missing LIST/sdta".to_string())?;
    let pdta_bytes = pdta_body.ok_or_else(|| "SoundFont missing LIST/pdta".to_string())?;

    let sdta_chunks = parse_subchunks(sdta_bytes)?;
    let pdta_chunks = parse_subchunks(pdta_bytes)?;

    let smpl_data = sdta_chunks
        .iter()
        .find(|chunk| &chunk.id == b"smpl")
        .map(|chunk| chunk.data)
        .ok_or_else(|| "SoundFont missing sdta/smpl chunk".to_string())?;

    let shdr_data = pdta_chunks
        .iter()
        .find(|chunk| &chunk.id == b"shdr")
        .map(|chunk| chunk.data)
        .ok_or_else(|| "SoundFont missing pdta/shdr chunk".to_string())?;

    let needs_sf3_decode = has_sf3_compressed_samples(shdr_data)?;
    let comp = compensate_ignored_filter_modulators(&pdta_chunks);

    if !needs_sf3_decode && comp.patched_igen.is_none() && comp.patched_pgen.is_none() {
        return Ok(None);
    }

    if !needs_sf3_decode {
        let mut new_pdta_body = Vec::with_capacity(pdta_bytes.len() + 16);
        for chunk in pdta_chunks {
            if &chunk.id == b"igen" {
                if let Some(new_igen) = comp.patched_igen.as_deref() {
                    write_chunk(&mut new_pdta_body, b"igen", new_igen);
                } else {
                    write_chunk(&mut new_pdta_body, &chunk.id, chunk.data);
                }
            } else if &chunk.id == b"pgen" {
                if let Some(new_pgen) = comp.patched_pgen.as_deref() {
                    write_chunk(&mut new_pdta_body, b"pgen", new_pgen);
                } else {
                    write_chunk(&mut new_pdta_body, &chunk.id, chunk.data);
                }
            } else {
                write_chunk(&mut new_pdta_body, &chunk.id, chunk.data);
            }
        }
        let mut body =
            Vec::with_capacity(info_bytes.len() + sdta_bytes.len() + new_pdta_body.len() + 64);
        body.extend_from_slice(b"sfbk");
        write_list(&mut body, b"INFO", info_bytes);
        write_list(&mut body, b"sdta", sdta_bytes);
        write_list(&mut body, b"pdta", &new_pdta_body);

        let mut out = Vec::with_capacity(body.len() + 8);
        out.extend_from_slice(b"RIFF");
        let riff_size = u32::try_from(body.len())
            .map_err(|_| "Patched SF2 exceeds 4 GB RIFF limit".to_string())?;
        out.extend_from_slice(&riff_size.to_le_bytes());
        out.extend_from_slice(&body);
        return Ok(Some(out));
    }

    let record_count = shdr_data.len() / SHDR_RECORD_SIZE;
    let sample_count = record_count.saturating_sub(1);

    // Pre-validate Vorbis byte slices and decode all SF3 Ogg Vorbis samples in parallel
    // using standard library scoped threads (zero extra crates, deterministic order).
    let mut vorbis_jobs: Vec<(usize, &[u8])> = Vec::new();
    for index in 0..sample_count {
        let base = index * SHDR_RECORD_SIZE;
        let sample_type = read_u16_le(shdr_data, base + 44)?;
        if (sample_type & SF3_VORBIS_FLAG) != 0 {
            let start = read_u32_le(shdr_data, base + 20)? as usize;
            let end = read_u32_le(shdr_data, base + 24)? as usize;
            if end < start || end > smpl_data.len() {
                return Err(format!(
                    "SF3 sample #{index} byte range {start}..{end} out of bounds (smpl len {})",
                    smpl_data.len()
                ));
            }
            vorbis_jobs.push((index, &smpl_data[start..end]));
        }
    }

    let mut decoded_vorbis: Vec<Option<Vec<i16>>> = vec![None; sample_count];
    if !vorbis_jobs.is_empty() {
        let worker_count = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(1)
            .clamp(1, 8)
            .min(vorbis_jobs.len());

        if worker_count <= 1 {
            for (index, ogg_slice) in vorbis_jobs {
                let pcm = if ogg_slice.is_empty() {
                    Vec::new()
                } else {
                    decode_ogg_vorbis_mono_i16(ogg_slice)?
                };
                decoded_vorbis[index] = Some(pcm);
            }
        } else {
            type DecodedBatch = Result<Vec<(usize, Vec<i16>)>, String>;
            let chunk_size = vorbis_jobs.len().div_ceil(worker_count);
            let mut results: Vec<DecodedBatch> = std::thread::scope(|scope| {
                let mut handles = Vec::with_capacity(worker_count);
                for chunk in vorbis_jobs.chunks(chunk_size) {
                    handles.push(scope.spawn(move || -> DecodedBatch {
                        let mut local = Vec::with_capacity(chunk.len());
                        for &(index, ogg_slice) in chunk {
                            let pcm = if ogg_slice.is_empty() {
                                Vec::new()
                            } else {
                                decode_ogg_vorbis_mono_i16(ogg_slice)?
                            };
                            local.push((index, pcm));
                        }
                        Ok(local)
                    }));
                }
                let mut out = Vec::with_capacity(handles.len());
                for handle in handles {
                    match handle.join() {
                        Ok(res) => out.push(res),
                        Err(_) => {
                            out.push(Err("SF3 Vorbis decode worker thread panicked".to_string()))
                        }
                    }
                }
                out
            });

            for batch in results.drain(..) {
                for (index, pcm) in batch? {
                    decoded_vorbis[index] = Some(pcm);
                }
            }
        }
    }

    let mut decoded_pcm: Vec<i16> = Vec::with_capacity(smpl_data.len() * 2);
    let mut new_shdr = shdr_data.to_vec();

    for (index, vorbis_slot) in decoded_vorbis.iter_mut().enumerate() {
        let base = index * SHDR_RECORD_SIZE;
        let start = read_u32_le(shdr_data, base + 20)? as usize;
        let end = read_u32_le(shdr_data, base + 24)? as usize;
        let start_loop = read_u32_le(shdr_data, base + 28)?;
        let end_loop = read_u32_le(shdr_data, base + 32)?;
        let sample_type = read_u16_le(shdr_data, base + 44)?;

        let new_start = u32::try_from(decoded_pcm.len())
            .map_err(|_| "Decoded SF3 PCM sample count exceeds u32".to_string())?;

        let (new_start_loop, new_end_loop, patched_type) = if (sample_type & SF3_VORBIS_FLAG) != 0 {
            let pcm = vorbis_slot.take().unwrap_or_default();
            let decoded_len = u32::try_from(pcm.len())
                .map_err(|_| "Decoded SF3 sample length exceeds u32".to_string())?;
            decoded_pcm.extend_from_slice(&pcm);

            let abs_loop_start = new_start.saturating_add(start_loop.min(decoded_len));
            let abs_loop_end = new_start
                .saturating_add(end_loop.min(decoded_len))
                .max(abs_loop_start);
            (abs_loop_start, abs_loop_end, sample_type & !SF3_VORBIS_FLAG)
        } else {
            // Uncompressed sample inside an SF3 container: byte offsets in SF3 spec are 16-bit PCM indices.
            let byte_start = start.saturating_mul(2);
            let byte_end = end.saturating_mul(2);
            if byte_end < byte_start || byte_end > smpl_data.len() {
                return Err(format!(
                    "Uncompressed sample #{index} range {start}..{end} out of bounds"
                ));
            }
            for pair in smpl_data[byte_start..byte_end].as_chunks::<2>().0 {
                decoded_pcm.push(i16::from_le_bytes(*pair));
            }
            let decoded_len = (end - start) as u32;
            let rel_loop_start = start_loop.saturating_sub(start as u32).min(decoded_len);
            let rel_loop_end = end_loop
                .saturating_sub(start as u32)
                .min(decoded_len)
                .max(rel_loop_start);
            (
                new_start.saturating_add(rel_loop_start),
                new_start.saturating_add(rel_loop_end),
                sample_type,
            )
        };

        let new_end = u32::try_from(decoded_pcm.len())
            .map_err(|_| "Decoded SF3 PCM sample end exceeds u32".to_string())?;

        // Append required SF2 zero guard samples after each waveform.
        decoded_pcm.resize(decoded_pcm.len() + SF2_POST_SAMPLE_PADDING, 0);

        new_shdr[base + 20..base + 24].copy_from_slice(&new_start.to_le_bytes());
        new_shdr[base + 24..base + 28].copy_from_slice(&new_end.to_le_bytes());
        new_shdr[base + 28..base + 32].copy_from_slice(&new_start_loop.to_le_bytes());
        new_shdr[base + 32..base + 36].copy_from_slice(&new_end_loop.to_le_bytes());
        new_shdr[base + 44..base + 46].copy_from_slice(&patched_type.to_le_bytes());
    }

    // Rebuild INFO chunk with ifil patched to 2.1 (standard SF2)
    let mut new_info_body = Vec::with_capacity(info_bytes.len());
    for chunk in parse_subchunks(info_bytes)? {
        if &chunk.id == b"ifil" {
            let sf2_version: [u8; 4] = [2, 0, 1, 0];
            write_chunk(&mut new_info_body, b"ifil", &sf2_version);
        } else {
            write_chunk(&mut new_info_body, &chunk.id, chunk.data);
        }
    }

    // Rebuild sdta chunk with uncompressed 16-bit PCM smpl payload
    let mut smpl_pcm_bytes = Vec::with_capacity(decoded_pcm.len() * 2);
    for sample in decoded_pcm {
        smpl_pcm_bytes.extend_from_slice(&sample.to_le_bytes());
    }
    let mut new_sdta_body = Vec::with_capacity(smpl_pcm_bytes.len() + 16);
    write_chunk(&mut new_sdta_body, b"smpl", &smpl_pcm_bytes);

    // Rebuild pdta chunk replacing shdr (and patched igen/pgen when modulator compensation applied)
    let mut new_pdta_body = Vec::with_capacity(pdta_bytes.len() + 16);
    for chunk in pdta_chunks {
        if &chunk.id == b"shdr" {
            write_chunk(&mut new_pdta_body, b"shdr", &new_shdr);
        } else if &chunk.id == b"igen" {
            if let Some(new_igen) = comp.patched_igen.as_deref() {
                write_chunk(&mut new_pdta_body, b"igen", new_igen);
            } else {
                write_chunk(&mut new_pdta_body, &chunk.id, chunk.data);
            }
        } else if &chunk.id == b"pgen" {
            if let Some(new_pgen) = comp.patched_pgen.as_deref() {
                write_chunk(&mut new_pdta_body, b"pgen", new_pgen);
            } else {
                write_chunk(&mut new_pdta_body, &chunk.id, chunk.data);
            }
        } else {
            write_chunk(&mut new_pdta_body, &chunk.id, chunk.data);
        }
    }

    // Assemble complete RIFF/sfbk container
    let mut body =
        Vec::with_capacity(new_info_body.len() + new_sdta_body.len() + new_pdta_body.len() + 64);
    body.extend_from_slice(b"sfbk");
    write_list(&mut body, b"INFO", &new_info_body);
    write_list(&mut body, b"sdta", &new_sdta_body);
    write_list(&mut body, b"pdta", &new_pdta_body);

    let mut out = Vec::with_capacity(body.len() + 8);
    out.extend_from_slice(b"RIFF");
    let riff_size = u32::try_from(body.len())
        .map_err(|_| "Converted SF2 exceeds 4 GB RIFF limit".to_string())?;
    out.extend_from_slice(&riff_size.to_le_bytes());
    out.extend_from_slice(&body);

    Ok(Some(out))
}

pub fn load_soundfont_from_bytes(bytes: &[u8]) -> Result<Arc<SoundFont>, String> {
    if let Some(converted_sf2) = convert_sf3_to_sf2_if_needed(bytes)? {
        let mut cursor = Cursor::new(converted_sf2);
        let sf = SoundFont::new(&mut cursor)
            .map_err(|err| format!("Failed to load converted SF3 SoundFont: {err:?}"))?;
        Ok(Arc::new(sf))
    } else {
        let mut cursor = Cursor::new(bytes);
        let sf = SoundFont::new(&mut cursor)
            .map_err(|err| format!("Failed to load SF2 SoundFont: {err:?}"))?;
        Ok(Arc::new(sf))
    }
}

pub fn load_soundfont_from_path(path: &Path) -> Result<Arc<SoundFont>, String> {
    let mut file =
        File::open(path).map_err(|err| format!("Failed to open SoundFont {path:?}: {err}"))?;
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes)
        .map_err(|err| format!("Failed to read SoundFont {path:?}: {err}"))?;
    load_soundfont_from_bytes(&bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn rejects_invalid_riff_header() {
        let result = load_soundfont_from_bytes(b"NOT_A_SOUNDFONT");
        assert!(result.is_err());
    }

    #[test]
    fn loads_bundled_musescore_sf3_with_parallel_decode_and_compensation() {
        let sf3_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("..")
            .join("public")
            .join("soundfonts")
            .join("MuseScore_General.sf3");
        if sf3_path.exists() {
            let sf = load_soundfont_from_path(&sf3_path)
                .expect("MuseScore_General.sf3 should decode and load cleanly");
            assert!(
                sf.get_presets().len() >= 128,
                "Expected >= 128 GM presets in MuseScore_General.sf3"
            );

            let settings = rustysynth::SynthesizerSettings::new(48_000);
            let mut synth = rustysynth::Synthesizer::new(&sf, &settings).expect("synth");
            synth.set_master_volume(1.0);
            synth.note_on(0, 60, 100);
            let mut l = vec![0.0_f32; 9600];
            let mut r = vec![0.0_f32; 9600];
            synth.render(&mut l, &mut r);
            let peak = l.iter().fold(0.0_f32, |a, &b| a.max(b.abs()));
            assert!(
                peak > 0.05,
                "MuseScore_General.sf3 Concert Grand peak too low: {peak}"
            );
        }
    }
}
