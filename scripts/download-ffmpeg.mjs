// Postbuild: fetch the pinned ffmpeg.wasm runtime into dist/ffmpeg/ so the
// site loads its audio engine from its own origin (pinned by sha256, split
// into parts under the 25 MB per-file limit). Nothing is committed to the
// source tree.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

const CORE_JS_URL = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.js";
const WASM_URL = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.wasm";
const WORKER_URL = "https://unpkg.com/@ffmpeg/ffmpeg@0.12.15/dist/umd/814.ffmpeg.js";
const CLASS_URL = "https://unpkg.com/@ffmpeg/ffmpeg@0.12.15/dist/umd/ffmpeg.js";

const SHA = {
  coreJs: "b266ab5b952555881dd6310663986994a182acb2b7ff25cf10a25f7a37ac2b21",
  wasm: "9f57947a5bd530d8f00c5b3f2cb2a3492faa7e5d823315342d6a8656d0a6b7b7",
  worker: "976f4174ae7da80c0d4f9523ee6dde3ecbce7dc2ee392b2a5322049abb9b8627",
  classJs: "ad4cfe957589995dea03fc8de1fd5e9f5cb4558a7282913172203082a65bbfaa",
};

const OUT = "dist/ffmpeg";
const PART_BYTES = 14 * 1024 * 1024;

async function fetchPinned(url, sha) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed ${res.status} for ${url}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const got = createHash("sha256").update(bytes).digest("hex");
  if (got !== sha) throw new Error(`sha256 mismatch for ${url}: got ${got}`);
  return bytes;
}

const coreJs = await fetchPinned(CORE_JS_URL, SHA.coreJs);
const worker = await fetchPinned(WORKER_URL, SHA.worker);
const wasm = await fetchPinned(WASM_URL, SHA.wasm);

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/ffmpeg-core.js`, coreJs);
writeFileSync(`${OUT}/814.ffmpeg.js`, worker);
writeFileSync(`${OUT}/ffmpeg.js`, await fetchPinned(CLASS_URL, SHA.classJs));

const parts = [];
for (let i = 0; i * PART_BYTES < wasm.length; i++) {
  const name = `ffmpeg-core.wasm.part${i + 1}`;
  writeFileSync(`${OUT}/${name}`, wasm.subarray(i * PART_BYTES, (i + 1) * PART_BYTES));
  parts.push({ name, bytes: Math.min(PART_BYTES, wasm.length - i * PART_BYTES) });
}
writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ parts, bytes: wasm.length }));
console.log(`ffmpeg runtime fetched: ${wasm.length} bytes in ${parts.length} part(s)`);
