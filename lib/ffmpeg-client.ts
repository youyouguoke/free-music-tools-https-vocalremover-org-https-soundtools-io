// Loads the pinned ffmpeg.wasm engine from the site's own origin (dist/ffmpeg/,
// filled by the postbuild step) with sha256 verification, and falls back to the
// pinned unpkg build in development when the dist files are absent. The core
// script, the worker script and the wasm all arrive as same-origin Blob URLs,
// so a cross-origin worker is never spawned.
import type { FFmpeg } from "@ffmpeg/ffmpeg";

const PINS = {
  coreJs: "b266ab5b952555881dd6310663986994a182acb2b7ff25cf10a25f7a37ac2b21",
  wasm: "9f57947a5bd530d8f00c5b3f2cb2a3492faa7e5d823315342d6a8656d0a6b7b7",
  worker: "976f4174ae7da80c0d4f9523ee6dde3ecbce7dc2ee392b2a5322049abb9b8627",
  classJs: "ad4cfe957589995dea03fc8de1fd5e9f5cb4558a7282913172203082a65bbfaa",
};

const LOCAL = "/ffmpeg/";
const CDN_CORE = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd/";
const CDN_WORKER = "https://unpkg.com/@ffmpeg/ffmpeg@0.12.15/dist/umd/";
// The UMD class script sets window.FFmpegWASM. It is loaded as a same-origin
// blob instead of being imported, because the package's ESM build constructs
// its worker URL in a way the bundler cannot resolve statically.
type FFmpegCtor = new () => FFmpeg;

function scriptToWindow(url: string): Promise<FFmpegCtor> {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = url;
    el.onload = () => {
      const api = (window as unknown as { FFmpegWASM?: { FFmpeg?: FFmpegCtor } }).FFmpegWASM;
      if (api?.FFmpeg) resolve(api.FFmpeg);
      else reject(new Error("ffmpeg class missing"));
    };
    el.onerror = () => reject(new Error("script failed"));
    document.head.appendChild(el);
  });
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return new Uint8Array(await res.arrayBuffer());
}

async function scriptBlobUrl(url: string, pin: string, patch?: (src: string) => string): Promise<string> {
  const bytes = await fetchBytes(url);
  if ((await sha256Hex(bytes.buffer as ArrayBuffer)) !== pin) {
    throw new Error("sha256 mismatch");
  }
  let source = new TextDecoder().decode(bytes as Uint8Array<ArrayBuffer>);
  if (patch) source = patch(source);
  return URL.createObjectURL(new Blob([source], { type: "application/javascript" }));
}

async function wasmBlobUrl(base: string, cdnBase: string): Promise<string> {
  const loadParts = async (b: string) => {
    const res = await fetch(`${b}manifest.json`);
    if (!res.ok) throw new Error("no manifest");
    const manifest = (await res.json()) as { parts: Array<{ name: string }> };
    const chunks: Uint8Array[] = [];
    for (const part of manifest.parts) chunks.push(await fetchBytes(b + part.name));
    let total = 0;
    for (const c of chunks) total += c.length;
    const all = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      all.set(c, off);
      off += c.length;
    }
    return all;
  };
  const loadSingle = async (b: string) => fetchBytes(`${b}ffmpeg-core.wasm`);
  let wasm: Uint8Array | null = null;
  for (const loader of [loadParts, loadSingle]) {
    for (const b of [base, cdnBase]) {
      try {
        const bytes = await loader(b);
        if ((await sha256Hex(bytes.buffer as ArrayBuffer)) === PINS.wasm) {
          wasm = bytes;
          break;
        }
        throw new Error("sha256 mismatch");
      } catch {
        // try the next loader/base
      }
    }
    if (wasm) break;
  }
  if (!wasm) throw new Error("engine-unavailable");
  return URL.createObjectURL(new Blob([wasm as Uint8Array<ArrayBuffer>], { type: "application/wasm" }));
}

let cached: Promise<FFmpeg> | null = null;

export function loadFfmpeg(): Promise<FFmpeg> {
  if (!cached) {
    cached = (async () => {
      const coreFrom = (base: string) =>
        scriptBlobUrl(
          `${base}ffmpeg-core.js`,
          PINS.coreJs,
          // Emscripten's UMD leaves the factory in a module-scoped `var` with
          // no export; publish it on self so the worker's module import finds it.
          (src) => `${src}\n;self.createFFmpegCore = createFFmpegCore;\n`,
        );
      const coreURL = await coreFrom(LOCAL).catch(() => coreFrom(CDN_CORE));
      const classWorkerURL = await scriptBlobUrl(
        `${LOCAL}814.ffmpeg.js`,
        PINS.worker,
        // The UMD class spawns this worker as a module worker, where
        // importScripts does not exist; import the core module natively
        // instead (the UMD core assigns self.createFFmpegCore either way).
        (src) => src.replace("importScripts(o)", "await import(o)"),
      ).catch(() => scriptBlobUrl(`${CDN_WORKER}814.ffmpeg.js`, PINS.worker));
      const wasmURL = await wasmBlobUrl(LOCAL, CDN_CORE);
      const classUrl = await scriptBlobUrl(
        `${LOCAL}ffmpeg.js`,
        PINS.classJs,
      ).catch(() => scriptBlobUrl(`${CDN_WORKER}ffmpeg.js`, PINS.classJs));
      const FFmpegCtor = await scriptToWindow(classUrl);
      const ffmpeg = new FFmpegCtor();
      await ffmpeg.load({ coreURL, wasmURL, classWorkerURL });
      return ffmpeg;
    })();
    cached.catch(() => {
      cached = null;
    });
  }
  return cached;
}
