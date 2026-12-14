//! Recording the user's voice while the talk key is held. The microphone is open only between
//! press and release; the audio stays in memory and goes to the local backend as one WAV.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread::JoinHandle;

/// The rate the speech model works at.
pub const TARGET_RATE: u32 = 16_000;
/// Shorter than this is a tap of the key, not a question.
const MIN_SECONDS: f32 = 0.4;
/// Longest question kept, so a forgotten key does not fill memory.
const MAX_SECONDS: f32 = 60.0;

struct Running {
    stop: Arc<AtomicBool>,
    samples: Arc<Mutex<Vec<f32>>>,
    rate: u32,
    thread: JoinHandle<()>,
}

#[derive(Default)]
pub struct Recorder {
    running: Option<Running>,
}

impl Recorder {
    /// Open the default microphone and start keeping what it hears (mono).
    pub fn start(&mut self) -> Result<(), String> {
        self.discard();
        let stop = Arc::new(AtomicBool::new(false));
        let samples = Arc::new(Mutex::new(Vec::<f32>::new()));
        let (ready_tx, ready_rx) = mpsc::channel::<Result<u32, String>>();
        let (stop2, samples2) = (stop.clone(), samples.clone());
        // The audio stream must live on one thread, so it gets its own.
        let thread = std::thread::spawn(move || {
            match open_stream(samples2) {
                Ok((stream, rate)) => {
                    let _ = ready_tx.send(Ok(rate));
                    while !stop2.load(Ordering::Relaxed) {
                        std::thread::sleep(std::time::Duration::from_millis(15));
                    }
                    drop(stream);
                }
                Err(e) => {
                    let _ = ready_tx.send(Err(e));
                }
            }
        });
        let rate = ready_rx
            .recv_timeout(std::time::Duration::from_secs(3))
            .map_err(|_| "the microphone did not start".to_string())??;
        self.running = Some(Running { stop, samples, rate, thread });
        Ok(())
    }

    /// Stop and return the recording as a 16 kHz mono WAV, or None if it was too short.
    pub fn finish(&mut self) -> Option<Vec<u8>> {
        let running = self.running.take()?;
        running.stop.store(true, Ordering::Relaxed);
        let _ = running.thread.join();
        let samples = std::mem::take(&mut *running.samples.lock().unwrap());
        let mono = resample(&samples, running.rate, TARGET_RATE);
        if (mono.len() as f32) < MIN_SECONDS * TARGET_RATE as f32 {
            return None;
        }
        Some(wav(&mono, TARGET_RATE))
    }

    pub fn discard(&mut self) {
        if let Some(running) = self.running.take() {
            running.stop.store(true, Ordering::Relaxed);
            let _ = running.thread.join();
        }
    }
}

fn open_stream(samples: Arc<Mutex<Vec<f32>>>) -> Result<(cpal::Stream, u32), String> {
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::SampleFormat;

    let device = cpal::default_host().default_input_device().ok_or("no microphone found")?;
    let config = device.default_input_config().map_err(|e| e.to_string())?;
    let rate = config.sample_rate();
    let channels = config.channels() as usize;
    let limit = (MAX_SECONDS * rate as f32) as usize;
    let push = move |frame_samples: &mut dyn Iterator<Item = f32>| {
        let mut buf = samples.lock().unwrap();
        let mut sum = 0.0;
        let mut n = 0;
        for s in frame_samples {
            sum += s;
            n += 1;
            if n == channels {
                if buf.len() < limit {
                    buf.push(sum / channels as f32);
                }
                sum = 0.0;
                n = 0;
            }
        }
    };
    let err = |e| eprintln!("microphone: {e}");
    let stream_config: cpal::StreamConfig = config.clone().into();
    let stream = match config.sample_format() {
        SampleFormat::F32 => {
            device.build_input_stream(stream_config, move |d: &[f32], _: &_| push(&mut d.iter().copied()), err, None)
        }
        SampleFormat::I16 => {
            device.build_input_stream(
                stream_config,
                move |d: &[i16], _: &_| push(&mut d.iter().map(|&s| s as f32 / 32768.0)),
                err,
                None,
            )
        }
        SampleFormat::U16 => {
            device.build_input_stream(
                stream_config,
                move |d: &[u16], _: &_| push(&mut d.iter().map(|&s| (s as f32 - 32768.0) / 32768.0)),
                err,
                None,
            )
        }
        other => return Err(format!("unsupported microphone format {other:?}")),
    }
    .map_err(|e| e.to_string())?;
    stream.play().map_err(|e| e.to_string())?;
    Ok((stream, rate))
}

/// Linear resampling: good enough for speech.
pub fn resample(input: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || input.is_empty() {
        return input.to_vec();
    }
    let out_len = (input.len() as u64 * to as u64 / from as u64) as usize;
    let step = from as f64 / to as f64;
    (0..out_len)
        .map(|i| {
            let pos = i as f64 * step;
            let j = pos as usize;
            let frac = (pos - j as f64) as f32;
            let a = input[j.min(input.len() - 1)];
            let b = input[(j + 1).min(input.len() - 1)];
            a + (b - a) * frac
        })
        .collect()
}

/// A 16-bit PCM mono WAV file.
pub fn wav(samples: &[f32], rate: u32) -> Vec<u8> {
    let data_len = (samples.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + data_len as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_len).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // mono
    out.extend_from_slice(&rate.to_le_bytes());
    out.extend_from_slice(&(rate * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    for s in samples {
        out.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resampling_keeps_the_duration() {
        let one_second = vec![0.5; 48_000];
        let out = resample(&one_second, 48_000, 16_000);
        assert_eq!(out.len(), 16_000);
        assert!((out[100] - 0.5).abs() < 1e-6);
    }

    #[test]
    fn wav_header_is_valid() {
        let bytes = wav(&[0.0, 1.0, -1.0], 16_000);
        assert_eq!(&bytes[0..4], b"RIFF");
        assert_eq!(&bytes[8..16], b"WAVEfmt ");
        assert_eq!(u32::from_le_bytes(bytes[24..28].try_into().unwrap()), 16_000);
        assert_eq!(bytes.len(), 44 + 6);
        assert_eq!(i16::from_le_bytes([bytes[46], bytes[47]]), 32767);
    }

    #[test]
    fn a_tap_is_not_a_question() {
        let mut r = Recorder::default();
        assert!(r.finish().is_none()); // never started
    }
}
