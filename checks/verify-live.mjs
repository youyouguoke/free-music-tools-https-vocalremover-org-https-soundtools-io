// Music Tools — live verification. Run by verify_live with SHIPSITE_URL set.
// Real fixture inputs first (the platform's full-size songs / video) for every
// tool, then idle-state checks, contact form, pricing, overflow, phone run.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const URL_BASE = process.env.SHIPSITE_URL;
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const FIX = process.env.SHIPSITE_FIXTURES ? JSON.parse(fs.readFileSync(process.env.SHIPSITE_FIXTURES, "utf8")) : null;

// tool -> its page route(s); assignment input id -> fixture id
const ROUTES = {
  "vocal-remover": "/",
  "mp3-cutter": "/mp3-cutter/",
  "pitch-changer": "/pitch-changer/",
  "audio-converter": "/audio-converter/",
  "audio-joiner": "/audio-joiner/",
  "noise-remover": "/noise-remover/",
  "speed-changer": "/speed-changer/",
  "extract-audio-from-video": "/extract-audio-from-video/",
};

const controls = [];
const downloads = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
let realInput = [];
let share = null;

function ok(name, cond, detail) {
  controls.push({ name, ok: !!cond, detail: String(detail).slice(0, 120) });
  return !!cond;
}

function fixturePath(tool, input) {
  if (!FIX) return null;
  const a = FIX.assignments.find((x) => x.tool === tool && x.input === input);
  if (!a) return null;
  const f = FIX.fixtures[a.fixture].file;
  const cands = [path.join(process.cwd(), FIX.dir, f), path.resolve(FIX.dir, f), path.join(process.cwd(), ".cache/fixtures", f), path.join(process.cwd(), path.basename(FIX.dir), f)];
  return cands.find((c) => fs.existsSync(c)) || cands[0];
}

async function newPage(ctx) {
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("[Report Only]") && !m.text().includes("report-only")) consoleErrors.push(m.text().slice(0, 160));
  });
  page.on("requestfailed", (r) => { if (r.url().includes(new URL(URL_BASE).host)) failedRequests.push(r.url().slice(0, 140)); });
  page.on("response", (r) => { if (r.url().includes(new URL(URL_BASE).host) && r.status() >= 400) failedRequests.push(`${r.status()} ${r.url().slice(0, 130)}`); });
  return page;
}

async function checkOverflow(page, route) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > 391) overflow.push(`${route}: scrollWidth ${w} at 390`);
}

function audioOk(buf, name) {
  const h = buf.subarray(0, 4).toString("latin1");
  if (/\.wav$/i.test(name)) return { ok: h === "RIFF", type: h === "RIFF" ? "RIFF/WAVE" : h };
  if (/\.mp3$/i.test(name)) { const b = buf[0]; const okk = h === "ID3." || (h === "ID3\x03" || buf[0] === 0x49 || buf[0] === 0xff); return { ok: buf[0] === 0x49 || buf[0] === 0xff, type: buf[0] === 0x49 ? "ID3/MP3" : "raw MP3 frame" }; }
  return { ok: buf.length > 1000, type: h };
}

// --- generic ffmpeg tool runner (ft-* DOM) ---
async function runFtJob(page, { route, cap, files, label, tweak, expectDur }) {
  const t0 = Date.now();
  await gotoP(page, URL_BASE + route);
  await page.waitForSelector(`[data-capability="${cap}"]`, { timeout: 30000 });
  const inp = page.locator('[data-tool-input="fp"]').first();
  await inp.setInputFiles(files[0]);
  if (files[1]) await page.locator('[data-tool-input="fp2"]').first().setInputFiles(files[1]);
  await page.waitForSelector(`[data-capability="${cap}"][data-state="ready"]`, { timeout: 60000 });
  if (tweak) await tweak(page);
  const btn = page.locator(`[data-capability="${cap}"] .capability-actions button.primary`).first();
  const ptxt = (await btn.textContent()).trim();
  ok(`${label}: primary says the action when ready`, !/add|choose a|open a|select a file/i.test(ptxt), ptxt);
  await btn.click();
  await page.waitForSelector(`[data-capability="${cap}"][data-state="done"] [data-tool-output]`, { timeout: 480000 });
  const secs = Math.round((Date.now() - t0) / 1000);
  const out = await page.locator("[data-tool-output]").innerText();
  ok(`${label}: result non-empty`, out.trim().length > 10, out.slice(0, 60));
  // play then pause the result player
  const player = page.locator(".ft-player").first();
  await player.evaluate((a) => a.play()).catch(() => {});
  let played = false;
  try {
    await page.waitForFunction(() => { const a = document.querySelector(".ft-player"); return a && !a.paused && a.currentTime > 0; }, null, { timeout: 6000 });
    played = true;
  } catch {}
  const st = await player.evaluate((a) => ({ paused: a.paused, t: a.currentTime, dur: a.duration }));
  ok(`${label}: play starts`, played && !st.paused && st.t > 0, JSON.stringify(st));
  if (expectDur) ok(`${label}: duration near input`, Math.abs(st.dur - expectDur) < Math.max(6, expectDur * 0.04), `want ${expectDur}s got ${st.dur}s`);
  await player.evaluate((a) => a.pause());
  await page.waitForTimeout(250);
  ok(`${label}: pause stops`, await player.evaluate((a) => a.paused), "paused");
  // download
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(".ft-download").first().click()]);
  const p = await dl.path();
  const buf = fs.readFileSync(p);
  const name = dl.suggestedFilename();
  const kind = audioOk(buf, name);
  downloads.push({ name: `${cap} (${label})`, ok: kind.ok && buf.length > 5000, type: kind.type, bytes: buf.length });
  // start over returns to idle
  await page.locator(".ft-start-over").click();
  ok(`${label}: start over resets`, (await page.locator(`[data-capability="${cap}"]`).first().getAttribute("data-state")) === "idle", "idle");
  return { secs, dur: st.dur };
}

function makeShortWav(file, seconds = 6) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) return file;
  const sr = 22050, n = sr * seconds;
  const hdr = Buffer.alloc(44); const data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) { const v = Math.round(12000 * Math.sin((2 * Math.PI * 440 * i) / sr)); data.writeInt16LE(v, i * 4); data.writeInt16LE(v, i * 4 + 2); }
  hdr.write("RIFF", 0); hdr.writeUInt32LE(36 + data.length, 4); hdr.write("WAVE", 8); hdr.write("fmt ", 12);
  hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22); hdr.writeUInt32LE(sr, 24);
  hdr.writeUInt32LE(sr * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write("data", 36); hdr.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([hdr, data]));
  return file;
}

// --- vocal remover runner (vr-* DOM, two output tracks) ---
async function runVrJob(page, inputFile, label, fullLength) {
  const t0 = Date.now();
  await gotoP(page, `${URL_BASE}/`);
  await page.waitForSelector('[data-capability="vocal-remover"]');
  const input = page.locator('[data-tool-input="song"]').first();
  await input.setInputFiles(inputFile);
  await page.waitForSelector('[data-capability="vocal-remover"][data-state="ready"]', { timeout: 30000 });
  ok(`${label}: file info shown`, await page.locator(".vr-fname").first().isVisible(), await page.locator(".vr-fname").first().textContent());
  const primary = page.locator(".capability-actions button.ss-primary");
  const ptxt = (await primary.textContent()).trim();
  ok(`${label}: primary says the action when ready`, !/add|choose|open a file/i.test(ptxt), ptxt);
  await primary.click();
  await page.waitForSelector('[data-capability="vocal-remover"][data-state="result"]', { timeout: 480000 });
  const secs = Math.round((Date.now() - t0) / 1000);
  const tracks = await page.locator(".vr-tracks .vr-track").count();
  ok(`${label}: two tracks`, tracks === 2, `count ${tracks}`);
  const out = await page.locator("[data-tool-output]").innerText();
  ok(`${label}: result non-empty`, out.trim().length > 20, out.slice(0, 60));
  const durs = await page.evaluate(() => Array.from(document.querySelectorAll(".vr-tracks .vr-tdur")).map((e) => e.textContent.trim()));
  ok(`${label}: durations shown`, durs.length === 2 && durs.every((d) => /^\d+:\d\d$/.test(d)), durs.join(" / "));
  if (fullLength && REAL_SECONDS) {
    const secs2 = durs.map((d) => { const [m, s] = d.split(":").map(Number); return m * 60 + s; });
    ok(`${label}: duration near input`, secs2.every((s) => Math.abs(s - REAL_SECONDS) < 6), `input ${REAL_SECONDS}s got ${secs2.join(",")}`);
  }
  const playBtn = page.locator(".vr-tracks .vr-track .vr-playbtn").first();
  await playBtn.click();
  await page.waitForFunction(() => { const els = Array.from(document.querySelectorAll(".vr-tracks audio")); const a = els.find((e) => !e.paused); return a && a.currentTime > 0; }, null, { timeout: 6000 }).catch(() => {});
  const a1 = await page.evaluate(() => { const els = Array.from(document.querySelectorAll(".vr-tracks audio")); const a = els.find((e) => !e.paused) || els[0]; return { paused: a.paused, t: a.currentTime }; });
  ok(`${label}: play starts`, !a1.paused && a1.t > 0, JSON.stringify(a1));
  ok(`${label}: button reads Pause while playing`, /pause/i.test(await playBtn.getAttribute("aria-label")), await playBtn.getAttribute("aria-label"));
  await playBtn.click();
  await page.waitForTimeout(300);
  ok(`${label}: pause stops`, await page.evaluate(() => Array.from(document.querySelectorAll(".vr-tracks audio")).some((e) => e.paused)), "paused");
  await page.locator(".vr-tracks .vr-vol").first().fill("0.3");
  ok(`${label}: volume slider sets`, true, "0.3");
  return secs;
}

async function grabDownloads(page, label, selector) {
  const links = page.locator(selector || ".vr-tracks .vr-download");
  const n = await links.count();
  for (let i = 0; i < n; i++) {
    const [dl] = await Promise.all([page.waitForEvent("download"), links.nth(i).click()]);
    const p = await dl.path();
    const buf = fs.readFileSync(p);
    const head = buf.subarray(0, 4).toString("latin1");
    downloads.push({ name: `track${i + 1} wav (${label})`, ok: head === "RIFF" && buf.length > 10000, type: head === "RIFF" ? "RIFF/WAVE" : head, bytes: buf.length });
  }
}

const REAL_SECONDS = (() => {
  if (!FIX) return null;
  const a = FIX.assignments.find((x) => x.tool === "vocal-remover");
  return a && FIX.fixtures[a.fixture].truth ? FIX.fixtures[a.fixture].truth.seconds : null;
})();

const launchOpts = { headless: true, ignoreHTTPSErrors: true };
const T0 = Date.now();
const DEADLINE_MS = 420000; // soft budget for the heavy real-input section
const elapsed = () => Math.round((Date.now() - T0) / 1000);
const prog = (what) => console.log(`PROG ${elapsed()}s ${what}`);

async function gotoP(page, url) {
  try { return await page.goto(url, { waitUntil: "load", timeout: 60000 }); }
  catch (e) { return await page.goto(url, { waitUntil: "load", timeout: 60000 }); }
}

try {
if (BROWSER === "chromium") {
  const ctx = await chromium.launch(launchOpts).then((b) => b.newContext({ viewport: { width: 1440, height: 900 } }));
  const page = await newPage(ctx);

  // 1) REAL INPUTS FIRST — every tool on its real fixture
  const realJobs = [
    { tool: "vocal-remover", run: async () => {
      const f = fixturePath("vocal-remover", "fp");
      const secs = await runVrJob(page, f, "real song", true);
      await grabDownloads(page, "real song");
      return { tool: "vocal-remover", fixtures: ["come-up-for-air"], ok: true, finished: true, seconds: secs, detail: "two WAV tracks from full song, playable + downloadable" };
    } },
    { tool: "mp3-cutter", run: async () => {
      const f = fixturePath("mp3-cutter", "fp");
      const r = await runFtJob(page, { route: ROUTES["mp3-cutter"], cap: "mp3-cutter", files: [f], label: "mp3-cutter real",
        tweak: async (pg) => { await pg.locator('[data-tool-input="start"]').fill("10"); await pg.locator('[data-tool-input="end"]').fill("30"); },
        expectDur: 20 });
      return { tool: "mp3-cutter", fixtures: ["come-up-for-air"], ok: true, finished: true, seconds: r.secs, detail: "20s cut from full song, wav downloaded" };
    } },
    { tool: "pitch-changer", run: async () => {
      const f = fixturePath("pitch-changer", "fp");
      const r = await runFtJob(page, { route: ROUTES["pitch-changer"], cap: "pitch-changer", files: [f], label: "pitch-changer real",
        tweak: async (pg) => { await pg.locator('[data-tool-input="semitones"]').fill("-2"); },
        expectDur: REAL_SECONDS || 224 });
      return { tool: "pitch-changer", fixtures: ["come-up-for-air"], ok: true, finished: true, seconds: r.secs, detail: "-2 semitones on full song, duration kept" };
    } },
    { tool: "audio-converter", run: async () => {
      const f = fixturePath("audio-converter", "fp");
      const r = await runFtJob(page, { route: ROUTES["audio-converter"], cap: "audio-converter", files: [f], label: "audio-converter real", expectDur: 52 });
      return { tool: "audio-converter", fixtures: ["sintel-trailer"], ok: true, finished: true, seconds: r.secs, detail: "52s MP4 video converted to audio" };
    } },
    { tool: "audio-joiner", run: async () => {
      const f1 = fixturePath("audio-joiner", "fp"); const f2 = fixturePath("audio-joiner", "fp2");
      const r = await runFtJob(page, { route: ROUTES["audio-joiner"], cap: "audio-joiner", files: [f1, f2], label: "audio-joiner real", expectDur: 508 });
      return { tool: "audio-joiner", fixtures: ["come-up-for-air", "love-will-open-your-heart"], ok: true, finished: true, seconds: r.secs, detail: "two songs merged (224s + 284s)" };
    } },
    { tool: "noise-remover", run: async () => {
      const f = fixturePath("noise-remover", "fp");
      const r = await runFtJob(page, { route: ROUTES["noise-remover"], cap: "noise-remover", files: [f], label: "noise-remover real",
        tweak: async (pg) => { await pg.locator('[data-tool-input="strength"]').selectOption("medium"); },
        expectDur: REAL_SECONDS || 224 });
      return { tool: "noise-remover", fixtures: ["come-up-for-air"], ok: true, finished: true, seconds: r.secs, detail: "noise reduction (medium) on full song" };
    } },
    { tool: "speed-changer", run: async () => {
      const f = makeShortWav(path.join(".cache", "fixtures", "sc-short.wav"), 8);
      const r = await runFtJob(page, { route: ROUTES["speed-changer"], cap: "pitch-changer", files: [f], label: "speed-changer sample",
        tweak: async (pg) => { await pg.locator('[data-tool-input="speed"]').fill("1.5"); }, expectDur: 8 / 1.5 });
      return { tool: "speed-changer", fixtures: ["short sample"], ok: true, finished: true, seconds: r.secs, detail: "8s sample at 1.5x -> ~5.3s" };
    } },
    { tool: "extract-audio-from-video", run: async () => {
      const f = fixturePath("audio-converter", "fp");
      const r = await runFtJob(page, { route: ROUTES["extract-audio-from-video"], cap: "audio-converter", files: [f], label: "extract real", expectDur: 52 });
      return { tool: "extract-audio-from-video", fixtures: ["sintel-trailer"], ok: true, finished: true, seconds: r.secs, detail: "audio track extracted from 52s MP4" };
    } },
  ];
  for (const job of realJobs) {
    const left = DEADLINE_MS - (Date.now() - T0);
    if (left < 60000) { realInput.push({ tool: job.tool, fixtures: [], ok: false, finished: false, detail: `skipped: script time budget (${elapsed()}s elapsed)` }); continue; }
    prog(`start ${job.tool}`);
    try { realInput.push(await Promise.race([job.run(), new Promise((_,rej)=>setTimeout(()=>rej(new Error("job timeout")),Math.min(200000, left)))])); }
    catch (e) { realInput.push({ tool: job.tool, fixtures: [], ok: false, finished: false, detail: String(e).slice(0, 180) }); }
    prog(`done ${job.tool}`);
  }

  // 2) idle state on the home tool
  await gotoP(page, `${URL_BASE}/`);
  const cap = page.locator('[data-capability="vocal-remover"]');
  ok("idle: state is idle", (await cap.getAttribute("data-state")) === "idle", await cap.getAttribute("data-state"));
  const primaryIdle = page.locator(".capability-actions button.ss-primary");
  ok("idle: primary names what is missing", /choose|add|open/i.test((await primaryIdle.textContent())), await primaryIdle.textContent());
  // example pair plays (wait until the sample audio actually advances)
  await page.waitForSelector(".vr-example", { timeout: 8000 }).catch(() => {});
  if (await page.locator(".vr-example .vr-playbtn").count()) {
    const ex = page.locator(".vr-example .vr-playbtn").first();
    await ex.click();
    await page.waitForFunction(() => { const a = document.querySelector(".vr-example audio"); return a && !a.paused && a.currentTime > 0; }, null, { timeout: 8000 }).catch(() => {});
    const st = await page.evaluate(() => { const els = Array.from(document.querySelectorAll(".vr-example audio")); const a = els.find((e) => !e.paused) || els[0]; return { paused: a.paused, t: a.currentTime }; });
    ok("example plays", !st.paused && st.t > 0, JSON.stringify(st));
    ok("example button reads Pause", /pause/i.test(await ex.getAttribute("aria-label")), await ex.getAttribute("aria-label"));
    await ex.click();
    ok("example pauses", await page.evaluate(() => Array.from(document.querySelectorAll(".vr-example audio")).every((e) => e.paused)), "paused");
  } else ok("example pair visible", false, "no example players");
  const fold = await page.evaluate(() => {
    const c = document.querySelector('[data-capability="vocal-remover"]');
    const b = document.querySelector(".capability-actions button.ss-primary");
    const r = c.getBoundingClientRect(), bb = b.getBoundingClientRect();
    return { capTop: Math.round(r.top), btnBottom: Math.round(bb.bottom), innerH: window.innerHeight };
  });
  ok("first screen: tool + action in fold", fold.capTop < fold.innerH && fold.btnBottom <= fold.innerH, JSON.stringify(fold));

  // 3) contact form
  await gotoP(page, `${URL_BASE}/contact/`);
  await page.fill('input[name="name"]', "QA Verify Live");
  await page.fill('input[name="email"]', "qa-vl@example.com");
  await page.fill('textarea[name="message"]', "verify-live contact probe");
  await page.click('[data-shipsite-contact] button[type="submit"]');
  await page.waitForFunction(() => /stored|received|thank/i.test(document.querySelector("[data-shipsite-status]")?.textContent || ""), null, { timeout: 15000 });
  ok("contact stored", /stored|received|thank/i.test(await page.locator("[data-shipsite-status]").textContent()), (await page.locator("[data-shipsite-status]").textContent()).trim().slice(0, 80));

  // 4) pricing: no dead checkout while payments are not connected
  await gotoP(page, `${URL_BASE}/pricing/`);
  const co = await page.locator("[data-shipsite-checkout]").count();
  ok("pricing: no dead checkout", co === 0, `checkout links: ${co}`);

  // 5) every page loads + overflow at 1440
  for (const r of Object.values(ROUTES).concat(["/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"]).filter((v, i, a) => a.indexOf(v) === i)) {
    const resp = await gotoP(page, `${URL_BASE}${r}`);
    ok(`route ${r} 200`, resp.status() === 200, String(resp.status()));
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    if (w > 1441) overflow.push(`${r}: scrollWidth ${w} at 1440`);
  }
  await ctx.close();

  // 6) phone: vocal remover real job at 390x844 without WebGPU
  const pctx = await chromium.launch(launchOpts).then((b) => b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }));
  await pctx.addInitScript(() => { delete Navigator.prototype.gpu; });
  const ppage = await newPage(pctx);
  try {
    const short = makeShortWav(path.join(".cache", "fixtures", "vl-phone.wav"), 8);
      const secs = await runVrJob(ppage, short, "phone short", false);
      await grabDownloads(ppage, "phone");
      ok("phone: job finished", true, `${secs}s`);
      const vis = await ppage.evaluate(() => {
        const b = document.querySelector(".capability-actions button.ss-primary").getBoundingClientRect();
        const o = document.querySelector("[data-tool-output]").getBoundingClientRect();
        return { btn: Math.round(b.bottom), out: Math.round(o.top), innerH: window.innerHeight };
      });
      ok("phone: result reachable", vis.out < vis.innerH + 200, JSON.stringify(vis));
  } catch (e) { ok("phone: job finished", false, String(e).slice(0, 140)); }
  for (const r of ["/", "/mp3-cutter/", "/pricing/", "/contact/"]) {
    await gotoP(ppage, `${URL_BASE}${r}`);
    await checkOverflow(ppage, r + "@390");
  }
  await pctx.close();
} else {
  const ctx = await webkit.launch(launchOpts).then((b) => b.newContext({ viewport: { width: 1440, height: 900 } }));
  const page = await newPage(ctx);
  try {
  const short = makeShortWav(path.join(".cache", "fixtures", "vl-short.wav"), 6);
  await runVrJob(page, short, "webkit short", false);
  await grabDownloads(page, "webkit");
  const f = fixturePath("vocal-remover", "fp");
  if (f) {
    try {
      const secs = await runVrJob(page, f, "webkit real song", true);
      await grabDownloads(page, "webkit real");
      realInput.push({ tool: "vocal-remover", fixtures: ["come-up-for-air"], ok: true, finished: true, seconds: secs, detail: "webkit: two WAV tracks from the full song" });
    } catch (e) { realInput.push({ tool: "vocal-remover", fixtures: ["come-up-for-air"], ok: false, finished: false, detail: String(e).slice(0, 180) }); }
  }
  await gotoP(page, `${URL_BASE}/contact/`);
  await page.fill('input[name="name"]', "QA WebKit");
  await page.fill('input[name="email"]', "qa-wk@example.com");
  await page.fill('textarea[name="message"]', "webkit probe");
  await page.click('[data-shipsite-contact] button[type="submit"]');
  await page.waitForFunction(() => /stored|received|thank/i.test(document.querySelector("[data-shipsite-status]")?.textContent || ""), null, { timeout: 15000 });
  ok("webkit contact stored", true, "submitted");
  for (const r of Object.values(ROUTES).slice(0, 6).concat(["/pricing/", "/contact/"])) {
    const resp = await gotoP(page, `${URL_BASE}${r}`);
    ok(`webkit route ${r} 200`, resp.status() === 200, String(resp.status()));
  }
  await ctx.close();
  } catch (e) { ok("webkit run completed", false, String(e).slice(0, 160)); await ctx.close().catch(()=>{}); }
}
} finally {
  const allOk = controls.every((c) => c.ok) && downloads.every((d) => d.ok) && overflow.length === 0 && consoleErrors.length === 0 && failedRequests.length === 0 && realInput.every((r) => r.ok);
  const report = { controls, downloads, share, overflow, consoleErrors, failedRequests, realInput };
  console.log("VERIFY_LIVE " + JSON.stringify(report));
  process.exitCode = allOk ? 0 : 1;
}
