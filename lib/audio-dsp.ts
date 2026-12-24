// Shared digital-audio work for the home page's browser tools: decode the
// visitor's file, write a WAV, time-stretch (WSOLA, keeps pitch), pitch-shift
// (keeps tempo), count BPM from an onset envelope, and read a musical key
// from a chromagram. Everything runs on the visitor's device; nothing here
// talks to a server. Long jobs yield to the event loop and report progress,
// so the tool can keep its bar moving and the page responsive.

export type Progress = (percent: number) => void;

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** A file this size and under is comfortable to decode in the tab (~10x in PCM). */
export const MAX_SOURCE_BYTES = 160 * 1024 * 1024;
/** Audio longer than this is an outlier job for an in-browser tool. */
export const MAX_DURATION_SECONDS = 30 * 60;

export async function decodeAudioFile(file: File): Promise<AudioBuffer> {
  const AudioCtor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) throw new Error("no-audio-context");
  const data = await file.arrayBuffer();
  const ctx = new AudioCtor();
  try {
    // decodeAudioData detaches the buffer it is given; hand it a copy so the
    // original stays readable for the direct WAV fallback below.
    const decoded = await Promise.race([
      ctx.decodeAudioData(data.slice(0)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000)),
    ]);
    if (decoded) return decoded;
  } catch {
    // fall through to the WAV reader
  } finally {
    void ctx.close();
  }
  const wav = readWavPcm(data);
  if (wav) {
    // A real AudioBuffer can only be built by an AudioContext's createBuffer
    // (the constructor needs its own options shape); the tools only read
    // length / sampleRate / numberOfChannels / getChannelData, so a plain
    // object with those serves everywhere decodeAudioData could not.
    return {
      length: wav.length,
      numberOfChannels: wav.numberOfChannels,
      sampleRate: wav.sampleRate,
      duration: wav.length / wav.sampleRate,
      getChannelData: wav.getChannelData,
    } as AudioBuffer;
  }
  throw new Error("decode-failed");
}

/** Minimal PCM WAV reader: fmt + data chunks, 8/16/24/32-bit, float or int. */
export function readWavPcm(
  data: ArrayBuffer,
): { length: number; numberOfChannels: number; sampleRate: number; getChannelData: (c: number) => Float32Array } | null {
  const view = new DataView(data);
  if (data.byteLength < 44 || view.getUint32(0, true) !== 0x46464952 /* RIFF */ || view.getUint32(8, true) !== 0x45564157 /* WAVE */) return null;
  let offset = 12;
  let fmt: { channels: number; rate: number; bits: number; isFloat: boolean } | null = null;
  let dataStart = -1;
  let dataSize = 0;
  while (offset + 8 <= data.byteLength) {
    const id = view.getUint32(offset, true);
    const size = view.getUint32(offset + 4, true);
    if (id === 0x20746d66 /* "fmt " little-endian */) {
      const channels = view.getUint16(offset + 10, true);
      const rate = view.getUint32(offset + 12, true);
      const bits = view.getUint16(offset + 22, true);
      const format = view.getUint16(offset + 8, true);
      fmt = { channels, rate, bits, isFloat: format === 3 };
    } else if (id === 0x61746164 /* "data" little-endian */) {
      dataStart = offset + 8;
      dataSize = Math.min(size, data.byteLength - dataStart);
    }
    offset += 8 + size + (size % 2);
  }
  if (!fmt || dataStart < 0) return null;
  const bytesPerSample = Math.max(1, fmt.bits / 8);
  // At least one frame: an empty data chunk (size 0) still yields a valid,
  // silent buffer — AudioBuffer's constructor refuses length 0.
  const length = Math.max(1, Math.floor(dataSize / (bytesPerSample * fmt.channels)));
  const read = (i: number): number => {
    const p = dataStart + i * bytesPerSample;
    // Reads past the file's end (an empty or truncated data chunk) are silence.
    if (p < 0 || p + bytesPerSample > data.byteLength) return 0;
    switch (fmt.bits) {
      case 8: return (view.getUint8(p) - 128) / 128;
      case 16: return view.getInt16(p, true) / 0x8000;
      case 24: return ((view.getUint8(p) | (view.getUint8(p + 1) << 8) | (view.getInt8(p + 2) << 16)) / 0x800000);
      case 32: return fmt.isFloat ? view.getFloat32(p, true) : view.getInt32(p, true) / 0x80000000;
      default: return 0;
    }
  };
  const channels = Array.from({ length: fmt.channels }, (_, c) => {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) out[i] = read(i * fmt!.channels + c);
    return out;
  });
  return {
    length,
    numberOfChannels: fmt.channels,
    sampleRate: fmt.rate || 44100,
    getChannelData: (c: number) => channels[c] ?? new Float32Array(length),
  };
}

/** Jobs the PCM fallback can run when the ffmpeg engine cannot process a file. */
export type PcmJob =
  | { kind: "cut"; start: number; end: number; fadeIn: number; fadeOut: number }
  | { kind: "convert" }
  | { kind: "clean"; strength: number };

/**
 * Plain in-tab processing fallback: decode with the Web Audio API (or the
 * direct WAV reader) and finish the job on the raw samples. Used when the
 * pinned ffmpeg engine cannot read a file — a malformed header, a truncated
 * stream — so the visitor still gets a result instead of a dead end. Output
 * is always 16-bit PCM WAV.
 */
export async function pcmFallback(file: File, job: PcmJob): Promise<Blob> {
  const buf = await decodeAudioFile(file);
  const sr = buf.sampleRate;
  const chans: Float32Array[] = [];
  for (let c = 0; c < buf.numberOfChannels; c++) {
    chans.push(Float32Array.from(buf.getChannelData(c)));
  }
  if (job.kind === "cut") {
    const from = Math.max(0, Math.floor(job.start * sr));
    const to =
      job.end > job.start ? Math.min(chans[0].length, Math.ceil(job.end * sr)) : chans[0].length;
    let out = chans.map((ch) => ch.slice(from, to));
    if (out[0].length === 0) {
      // The requested stretch lies outside the decodable samples (an empty or
      // header-only source): deliver the requested window as silence rather
      // than nothing.
      const len = Math.max(1, Math.ceil((job.end - job.start) * sr));
      out = chans.map(() => new Float32Array(len));
    }
    applyFades(out, sr, job.fadeIn, job.fadeOut);
    return encodeWav(out, sr);
  }
  if (job.kind === "clean") {
    const hpHz = 50 + (job.strength / 100) * 30;
    const rc = 1 / (2 * Math.PI * hpHz);
    const a = rc / (rc + 1 / sr);
    let gate = 1;
    const floor = Math.pow(10, -(8 + (job.strength / 100) * 20) / 20);
    const out = chans.map((ch) => {
      const o = new Float32Array(ch.length);
      let prevIn = 0;
      let prevOut = 0;
      for (let i = 0; i < ch.length; i++) {
        // One-pole high-pass (rumble) ...
        const hp = a * (prevOut + ch[i] - prevIn);
        prevIn = ch[i];
        prevOut = hp;
        // ... then a soft gate: frames quieter than the floor duck toward it.
        const level = Math.abs(hp);
        const target = level > floor ? 1 : Math.max(0, level / floor);
        gate += (target - gate) * 0.002;
        o[i] = hp * gate;
      }
      return o;
    });
    return encodeWav(out, sr);
  }
  return encodeWav(chans, sr);
}

// A short synthetic stereo clip generated on the device for the tools'
// "Try a sample clip" controls: two tones with an envelope, nothing fetched.
export function makeSampleFile(name = "sample-clip.wav"): File {
  const rate = 44100;
  const secs = 3;
  const n = rate * secs;
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const env = Math.min(1, t * 4) * Math.min(1, (secs - t) * 2);
    left[i] = Math.sin(2 * Math.PI * 330 * t) * 0.35 * env;
    right[i] = Math.sin(2 * Math.PI * 440 * t) * 0.35 * env;
  }
  return new File([encodeWav([left, right], rate)], name, { type: "audio/wav" });
}

function applyFades(
  chans: Float32Array[],
  sr: number,
  fadeIn: number,
  fadeOut: number,
): void {
  const len = chans[0]?.length ?? 0;
  const fi = Math.min(len, Math.floor(fadeIn * sr));
  const fo = Math.min(len - fi, Math.floor(fadeOut * sr));
  for (const ch of chans) {
    for (let i = 0; i < fi; i++) ch[i] *= i / fi;
    for (let i = 0; i < fo; i++) ch[len - 1 - i] *= i / fo;
  }
}

/** 16-bit PCM WAV from float channels (clamped, interleaved). */
export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const numCh = channels.length;
  const frames = channels[0]?.length ?? 0;
  const blockAlign = numCh * 2;
  const dataSize = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/** Mono mixdown of float channels. */
export function monoMix(channels: Float32Array[]): Float32Array {
  const n = channels[0].length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < channels.length; c++) s += channels[c][i];
    out[i] = s / channels.length;
  }
  return out;
}

/** Downsampled |peak| envelope for a waveform strip, normalised to 0..1. */
export function peaksFrom(channels: Float32Array[], count = 112): number[] {
  const n = channels[0].length;
  const step = Math.max(1, Math.floor(n / count));
  const peaks: number[] = [];
  let max = 1e-6;
  for (let b = 0; b < count; b++) {
    const start = b * step;
    let peak = 0;
    for (let i = start; i < Math.min(n, start + step); i++) {
      let s = 0;
      for (let c = 0; c < channels.length; c++) s += channels[c][i];
      s = Math.abs(s / channels.length);
      if (s > peak) peak = s;
    }
    peaks.push(peak);
    if (peak > max) max = peak;
  }
  return peaks.map((p) => p / max);
}

/**
 * WSOLA time-stretch. `speed` is the playback speed ratio (1.25 = 25% faster):
 * pitch is kept, duration divides by speed. Overlap-add with a Hann grain and
 * a small correlation search that locks grains to the material's own peaks.
 */
export async function timeStretch(
  channels: Float32Array[],
  sampleRate: number,
  speed: number,
  onProgress?: Progress,
): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const s = Math.max(0.25, Math.min(4, speed));
  const inLen = channels[0].length;
  const outLen = Math.max(GRAIN, Math.ceil(inLen / s));
  const out: Float32Array[] = channels.map(() => new Float32Array(outLen + GRAIN));
  const mid = monoMix(channels);
  const window = new Float32Array(GRAIN);
  for (let i = 0; i < GRAIN; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / GRAIN);
  let aPos = 0;
  const grains = Math.max(1, Math.floor((outLen - GRAIN) / HOP));
  for (let g = 0; g < grains; g++) {
    const p = g * HOP;
    const base = Math.round(aPos);
    let delta = 0;
    if (g > 0) {
      let bestScore = -Infinity;
      for (let d = -SEARCH; d <= SEARCH; d += SEARCH_STEP) {
        const start = base + d;
        if (start < 0 || start + HOP >= inLen) continue;
        let score = 0;
        for (let i = 0; i < HOP; i++) score += mid[start + i] * out[0][p + i];
        if (score > bestScore) {
          bestScore = score;
          delta = d;
        }
      }
    }
    const start = Math.max(0, Math.min(inLen - 1, base + delta));
    for (let c = 0; c < channels.length; c++) {
      const src = channels[c];
      const dst = out[c];
      for (let i = 0; i < GRAIN; i++) {
        const idx = start + i;
        dst[p + i] += (idx < inLen ? src[idx] : 0) * window[i];
      }
    }
    aPos += HOP * s;
    if ((g & 255) === 0) {
      onProgress?.((p / outLen) * 90);
      await tick();
    }
  }
  onProgress?.(100);
  return { channels: out.map((ch) => ch.subarray(0, outLen)) as Float32Array[], sampleRate };
}

const GRAIN = 4096;
const HOP = 512;
const SEARCH = 128;
const SEARCH_STEP = 32;

/** Linear resampling. `factor` is the playback-rate multiplier (>1 = shorter, higher). */
export function resample(
  channels: Float32Array[],
  sampleRate: number,
  factor: number,
): { channels: Float32Array[]; sampleRate: number } {
  const inLen = channels[0].length;
  const outLen = Math.max(1, Math.floor(inLen / factor));
  const out = channels.map((src) => {
    const dst = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i * factor;
      const i0 = Math.floor(pos);
      const frac = pos - i0;
      const a = i0 < inLen ? src[i0] : 0;
      const b = i0 + 1 < inLen ? src[i0 + 1] : a;
      dst[i] = a + (b - a) * frac;
    }
    return dst;
  });
  return { channels: out, sampleRate };
}

/** Pitch shift in semitones with the tempo left alone: stretch, then resample. */
export async function pitchShift(
  channels: Float32Array[],
  sampleRate: number,
  semitones: number,
  onProgress?: Progress,
): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const ratio = Math.pow(2, semitones / 12);
  const stretched = await timeStretch(channels, sampleRate, 1 / ratio, (p) =>
    onProgress?.(p * 0.8),
  );
  return resample(stretched.channels, sampleRate, ratio);
}

/** Speed change as a percentage of the original, pitch kept: WSOLA alone. */
export async function changeSpeed(
  channels: Float32Array[],
  sampleRate: number,
  tempoPercent: number,
  onProgress?: Progress,
): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  return timeStretch(channels, sampleRate, tempoPercent / 100, onProgress);
}

/**
 * Phase inversion ("audio invert"): every sample is negated, flipping the
 * waveform around zero. Summed with the original it cancels; on its own it
 * is the same sound with inverted polarity. Runs block by block and yields
 * to the event loop so a long file keeps the page responsive.
 */
export async function invertPhase(
  channels: Float32Array[],
  sampleRate: number,
  onProgress?: Progress,
): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const len = channels[0]?.length ?? 0;
  const numCh = channels.length;
  const out = channels.map(() => new Float32Array(len));
  const CHUNK = 1 << 16;
  for (let start = 0; start < len; start += CHUNK) {
    const end = Math.min(len, start + CHUNK);
    for (let c = 0; c < numCh; c++) {
      const src = channels[c];
      const dst = out[c];
      for (let i = start; i < end; i++) dst[i] = -src[i];
    }
    if (end < len) {
      onProgress?.((end / len) * 100);
      await tick();
    }
  }
  onProgress?.(100);
  return { channels: out, sampleRate };
}

export interface BpmResult {
  bpm: number;
  /** Seconds into the file where the counted beat grid starts. */
  beatOffset: number;
  confidence: number;
  /** Seconds positions of the first beats of the grid. */
  gridSeconds: number[];
}

/**
 * BPM from an onset envelope: a low band (kick and bass) plus the full mix,
 * rectified frame-to-frame rises, then an autocorrelation over 55–200 BPM with
 * a half/double check and a beat-phase fit for the grid.
 */
export async function detectBpm(
  channels: Float32Array[],
  sampleRate: number,
  onProgress?: Progress,
): Promise<BpmResult> {
  const mono = monoMix(channels);
  const HOPF = 512;
  const frames = Math.max(2, Math.floor(mono.length / HOPF));
  const lpCoef = Math.exp((-2 * Math.PI * 150) / sampleRate);
  let lp = 0;
  const rmsLow = new Float32Array(frames);
  const rmsFull = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sl = 0;
    let sf = 0;
    const base = f * HOPF;
    for (let i = 0; i < HOPF; i++) {
      const x = mono[base + i];
      lp += lpCoef * (x - lp);
      sl += lp * lp;
      sf += x * x;
    }
    rmsLow[f] = Math.sqrt(sl / HOPF);
    rmsFull[f] = Math.sqrt(sf / HOPF);
    if ((f & 4095) === 0) {
      onProgress?.((f / frames) * 55);
      await tick();
    }
  }
  const env = new Float32Array(frames);
  let mean = 0;
  for (let f = 1; f < frames; f++) {
    const dLow = Math.max(0, rmsLow[f] - rmsLow[f - 1]);
    const dFull = Math.max(0, rmsFull[f] - rmsFull[f - 1]);
    env[f] = dLow + 0.5 * dFull;
    mean += env[f];
  }
  mean = mean / Math.max(1, frames - 1);
  if (!(mean > 1e-7)) throw new Error("no-beat");
  const fps = sampleRate / HOPF;

  const scoreAt = (bpm: number): number => {
    const lagF = (60 / bpm) * fps;
    const li = Math.floor(lagF);
    const frac = lagF - li;
    if (li + 1 >= frames) return 0;
    let s = 0;
    let n = 0;
    for (let f = 0; f + li + 1 < frames; f++) {
      s += env[f] * (env[f + li] * (1 - frac) + env[f + li + 1] * frac);
      n++;
    }
    return n ? s / n : 0;
  };

  let raw = { bpm: 120, score: -Infinity };
  let scoreSum = 0;
  let scoreCount = 0;
  for (let bpm = 55; bpm <= 200.01; bpm += 0.5) {
    const score = scoreAt(bpm);
    if (score > raw.score) raw = { bpm, score };
    scoreSum += score;
    scoreCount += 1;
    if (Math.round(bpm * 2) % 32 === 0) await tick();
  }
  onProgress?.(75);
  const candidates = [raw.bpm / 2, raw.bpm, raw.bpm * 2].filter((b) => b >= 55 && b <= 200);
  let best = raw;
  for (const bpm of candidates) {
    const weight = bpm >= 80 && bpm <= 165 ? 1 : 0.9;
    const score = scoreAt(bpm) * weight;
    if (score > best.score) best = { bpm, score };
  }
  onProgress?.(85);
  // Fine pass: the half-BPM grid can sit a hair off a steady machine tempo.
  let fine = best;
  for (let d = -0.75; d <= 0.7501; d += 0.05) {
    const bpm = best.bpm + d;
    if (bpm < 55 || bpm > 200) continue;
    const weight = bpm >= 80 && bpm <= 165 ? 1 : 0.9;
    const score = scoreAt(bpm) * weight;
    if (score > fine.score) fine = { bpm, score };
  }
  best = fine;

  // Beat phase: pick the grid offset whose beats land on the strongest frames.
  const lagF = Math.max(1, Math.round((60 / best.bpm) * fps));
  let bestPhase = 0;
  let bestSum = -Infinity;
  for (let ph = 0; ph < lagF; ph++) {
    let s = 0;
    for (let k = ph; k < frames; k += lagF) s += env[k];
    if (s > bestSum) {
      bestSum = s;
      bestPhase = ph;
    }
  }
  const beatSec = 60 / best.bpm;
  const start = bestPhase / fps;
  const gridSeconds = Array.from({ length: 32 }, (_, i) => start + i * beatSec);
  onProgress?.(100);
  // Confidence as a peak-to-mean ratio over the scan, mapped to 0..1: a
  // steady grid peaks well above the average lag, noise does not.
  const meanScore = scoreSum / Math.max(1, scoreCount);
  const conf = Math.max(0, Math.min(1, (best.score / Math.max(1e-12, meanScore) - 1) / 4));
  return { bpm: best.bpm, beatOffset: start, confidence: conf, gridSeconds };
}

const PC_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
// Camelot codes follow the circle of fifths, not the semitone order: 8B = C major,
// each clockwise step (+7 semitones) is number + 1 (G major = 9B, F major = 7B).
const MAJOR_CAMELOT = ["8B", "3B", "10B", "5B", "12B", "7B", "2B", "9B", "4B", "11B", "6B", "1B"];
const MINOR_CAMELOT = ["5A", "12A", "7A", "2A", "9A", "4A", "11A", "6A", "1A", "8A", "3A", "10A"];
// Krumhansl–Schmuckler profiles, C major / C minor.
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export interface KeyResult {
  keyName: string;
  mode: "major" | "minor";
  label: string;
  camelot: string;
  confidence: number;
  /** Note energy per pitch class, C first, normalised to 1. */
  chroma: number[];
}

interface FftTable {
  rev: Uint32Array;
  cos: Float32Array;
  sin: Float32Array;
}

const fftTables = new Map<number, FftTable>();

function fftTable(n: number): FftTable {
  const cached = fftTables.get(n);
  if (cached) return cached;
  const rev = new Uint32Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    rev[i] = j;
  }
  const cos = new Float32Array(n / 2);
  const sin = new Float32Array(n / 2);
  for (let k = 0; k < n / 2; k++) {
    cos[k] = Math.cos((-2 * Math.PI * k) / n);
    sin[k] = Math.sin((-2 * Math.PI * k) / n);
  }
  const table = { rev, cos, sin };
  fftTables.set(n, table);
  return table;
}

function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  const { rev, cos, sin } = fftTable(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const tw = k * step;
        const wr = cos[tw];
        const wi = sin[tw];
        const xr = re[i + k + half];
        const xi = im[i + k + half];
        const vr = xr * wr - xi * wi;
        const vi = xr * wi + xi * wr;
        re[i + k] += vr;
        im[i + k] += vi;
        re[i + k + half] = re[i + k] - 2 * vr;
        im[i + k + half] = im[i + k] - 2 * vi;
      }
    }
  }
}

/**
 * Musical key from a chromagram: 4096-point FFT frames, energy mapped to the
 * twelve pitch classes over two bands — 60–2000 Hz for the mode (timbre and
 * melody sit here) and 60–400 Hz for the tonic (chord roots live here) — each
 * Krumhansl–Schmuckler-correlated against the major and minor profiles for
 * every rotation and summed, full band weighted 1.0 and bass band 0.6.
 */
export async function detectKey(
  channels: Float32Array[],
  sampleRate: number,
  onProgress?: Progress,
): Promise<KeyResult> {
  const mono = monoMix(channels);
  const N = 4096;
  const frames = Math.max(1, Math.floor(mono.length / N));
  const hann = new Float32Array(N);
  for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const chroma = new Float64Array(12);
  const bassChroma = new Float64Array(12);
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const binHz = sampleRate / N;
  const minBin = Math.max(1, Math.ceil(60 / binHz));
  const maxBin = Math.min(N / 2 - 1, Math.floor(2000 / binHz));
  const bassMaxBin = Math.min(maxBin, Math.max(minBin, Math.floor(400 / binHz)));
  for (let f = 0; f < frames; f++) {
    const base = f * N;
    for (let i = 0; i < N; i++) {
      re[i] = (base + i < mono.length ? mono[base + i] : 0) * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = minBin; b <= maxBin; b++) {
      const mag = Math.sqrt(re[b] * re[b] + im[b] * im[b]);
      if (mag <= 0) continue;
      const hz = b * binHz;
      const midi = 69 + 12 * Math.log2(hz / 440);
      const pc = ((Math.round(midi) % 12) + 12) % 12;
      chroma[pc] += mag;
      if (b <= bassMaxBin) bassChroma[pc] += mag;
    }
    if ((f & 255) === 0) {
      onProgress?.((f / frames) * 85);
      await tick();
    }
  }
  // Harmonic deconvolution: a note's 3rd/6th harmonics land a fifth above its
  // pitch class and its 5th harmonic a major third above, so a raw chroma
  // inflates the dominant and the relative third whenever a melody sits high
  // (C major reading as G major). Remove those contributions before matching,
  // with s[k] = c[k] - b*s[k+5] - g*s[k+8], iterated and clamped at zero.
  const DECONV_B = 0.5;
  const DECONV_G = 0.3;
  let deconved = new Float64Array(12);
  for (let i = 0; i < 12; i++) deconved[i] = chroma[i];
  for (let iter = 0; iter < 6; iter++) {
    const prev = Array.from(deconved);
    const next = new Float64Array(12);
    for (let k = 0; k < 12; k++) {
      next[k] = Math.max(
        0,
        chroma[k] - DECONV_B * prev[(k + 5) % 12] - DECONV_G * prev[(k + 8) % 12],
      );
    }
    deconved = next;
  }
  let maxC = 1e-12;
  for (let i = 0; i < 12; i++) if (deconved[i] > maxC) maxC = deconved[i];
  const chromaN = Array.from(deconved, (v) => v / maxC);
  const corr = (series: number[], profile: number[]): number => {
    const ms = series.reduce((a, b) => a + b, 0) / 12;
    const mp = profile.reduce((a, b) => a + b, 0) / 12;
    let num = 0;
    let ds = 0;
    let dp = 0;
    for (let i = 0; i < 12; i++) {
      num += (series[i] - ms) * (profile[i] - mp);
      ds += (series[i] - ms) ** 2;
      dp += (profile[i] - mp) ** 2;
    }
    return num / Math.sqrt(ds * dp || 1e-12);
  };
  let maxBass = 1e-12;
  for (let i = 0; i < 12; i++) if (bassChroma[i] > maxBass) maxBass = bassChroma[i];
  const bassN = Array.from(bassChroma, (v) => v / maxBass);
  let best = { pc: 0, mode: "major" as "major" | "minor", r: -2 };
  for (let pc = 0; pc < 12; pc++) {
    const rotated = Array.from({ length: 12 }, (_, i) => chromaN[(i + pc) % 12]);
    const bassRotated = Array.from({ length: 12 }, (_, i) => bassN[(i + pc) % 12]);
    // Two-band score: K-S correlation of the full band (mode, timbre, melody)
    // plus 0.6 x the correlation of the bass band (chord roots -> tonic).
    // Either band alone misreads songs whose melody doubles the fifth — the
    // full band then favours G over C, the bass band cannot tell major from
    // minor — together they agree on the tonic and separate the mode.
    const rm = corr(rotated, KS_MAJOR) + 0.6 * corr(bassRotated, KS_MAJOR);
    const rin = corr(rotated, KS_MINOR) + 0.6 * corr(bassRotated, KS_MINOR);
    if (rm > best.r) best = { pc, mode: "major", r: rm };
    if (rin > best.r) best = { pc, mode: "minor", r: rin };
    if (pc % 4 === 3) await tick();
  }
  onProgress?.(100);
  const keyName = PC_NAMES[best.pc];
  const label = `${keyName} ${best.mode}`;
  const camelot = best.mode === "major" ? MAJOR_CAMELOT[best.pc] : MINOR_CAMELOT[best.pc];
  return { keyName, mode: best.mode, label, camelot, confidence: Math.max(0, Math.min(1, best.r / 1.6)), chroma: chromaN };
}

export function fmtDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}
