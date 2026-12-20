// One-off generator for the licensed example pair shown beside the tool.
// Source: "Maple Leaf Rag" — Scott Joplin, perf. United States Air Force Band,
// Strolling Strings (US Government work, public domain, Wikimedia Commons).
// The instrumental/vocals WAVs are produced by the site's own centre-channel
// cancellation (the same math as components/native/VocalRemoverTool.tsx), so
// the page shows the tool's real output on a real public-domain recording.
import ffmpegPath from "ffmpeg-static";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const SRC = ".cache/maple.mp3";
const SECONDS = 14;
const RATE = 44100;

const raw = execFileSync(ffmpegPath, [
  "-hide_banner", "-loglevel", "error", "-i", SRC, "-t", String(SECONDS),
  "-ar", String(RATE), "-ac", "2", "-f", "s16le", "pipe:1",
], { maxBuffer: 64 * 1024 * 1024 });

const n = raw.length / 4; // frames (2 ch × s16)
const L = new Float32Array(n), R = new Float32Array(n);
for (let i = 0; i < n; i++) {
  L[i] = raw.readInt16LE(i * 4) / 32768;
  R[i] = raw.readInt16LE(i * 4 + 2) / 32768;
}
console.log("frames:", n, "channels: 2");

const instL = new Float32Array(n), instR = new Float32Array(n);
const vocL = new Float32Array(n), vocR = new Float32Array(n);
let midEnergy = 0, sideEnergy = 0;
for (let i = 0; i < n; i++) {
  const l = L[i], r = R[i];
  const mid = (l + r) / 2, side = (l - r) / 2;
  midEnergy += mid * mid; sideEnergy += side * side;
  instL[i] = side + mid * 0.35;
  instR[i] = -side + mid * 0.35;
  vocL[i] = mid; vocR[i] = mid;
}
console.log("centre/side energy ratio:", (Math.sqrt(midEnergy) / Math.sqrt(sideEnergy)).toFixed(3));

function wav(chL, chR) {
  const bytes = 44 + n * 4;
  const v = new DataView(new ArrayBuffer(bytes));
  const text = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  text(0, "RIFF"); v.setUint32(4, bytes - 8, true); text(8, "WAVE");
  text(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  text(36, "data"); v.setUint32(40, n * 4, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (const ch of [chL, chR]) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
    }
  }
  return Buffer.from(v.buffer);
}

writeFileSync("public/examples/original.wav", wav(L, R));
writeFileSync("public/examples/instrumental.wav", wav(instL, instR));
writeFileSync("public/examples/vocals.wav", wav(vocL, vocR));
console.log("wrote public/examples/{original,instrumental,vocals}.wav");
