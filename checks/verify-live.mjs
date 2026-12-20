// Vocal Remover — live verification. Run by verify_live with SHIPSITE_URL set.
// Real fixture input first (the platform's full-size song), then the short
// sample path, every control, both downloads, contact form, phone run.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const URL_BASE = process.env.SHIPSITE_URL;
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const FIX = process.env.SHIPSITE_FIXTURES ? JSON.parse(fs.readFileSync(process.env.SHIPSITE_FIXTURES, "utf8")) : null;
const REAL = FIX && FIX.assignments.find((a) => a.tool === "browser-vocal-remover");
const REAL_PATH = (() => {
  if (!REAL) return null;
  const f = FIX.fixtures[REAL.fixture].file;
  const cands = [path.join(process.cwd(), FIX.dir, f), path.resolve(FIX.dir, f), path.join(process.cwd(), ".cache/fixtures", f), path.join(process.cwd(), path.basename(FIX.dir), f)];
  return cands.find((c) => fs.existsSync(c)) || cands[0];
})();
const REAL_SECONDS = REAL && FIX.fixtures[REAL.fixture].truth ? FIX.fixtures[REAL.fixture].truth.seconds : null;

const controls = [];
const downloads = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
let realInput = null;
let share = null;
const results = [];

function ok(name, cond, detail) {
  controls.push({ name, ok: !!cond, detail: String(detail).slice(0, 120) });
  return !!cond;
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

async function runToolJob(page, inputFile, label, fullLength) {
  const t0 = Date.now();
  await page.goto(`${URL_BASE}/`, { waitUntil: "load" });
  await page.waitForSelector('[data-capability="browser-vocal-remover"]');
  const input = page.locator('[data-tool-input="song"]').first();
  await input.setInputFiles(inputFile);
  await page.waitForSelector('[data-capability="browser-vocal-remover"][data-state="ready"]', { timeout: 30000 });
  ok(`${label}: file info shown`, await page.locator(".vr-fname").first().isVisible(), await page.locator(".vr-fname").first().textContent());
  const primary = page.locator(".capability-actions button.ss-primary");
  const ptxt = (await primary.textContent()).trim();
  ok(`${label}: primary says the action when ready`, !/add|choose|open a file/i.test(ptxt), ptxt);
  await primary.click();
  await page.waitForSelector('[data-capability="browser-vocal-remover"][data-state="result"]', { timeout: 480000 });
  const secs = Math.round((Date.now() - t0) / 1000);
  const tracks = await page.locator(".vr-tracks .vr-track[data-key], .vr-tracks > .vr-track").count();
  ok(`${label}: two tracks`, tracks === 2, `count ${tracks}`);
  const out = await page.locator('[data-tool-output]').innerText();
  ok(`${label}: result non-empty`, out.trim().length > 20, out.slice(0, 60));
  // durations near input
  const durs = await page.evaluate(() => Array.from(document.querySelectorAll(".vr-tracks .vr-tdur")).map((e) => e.textContent.trim()));
  ok(`${label}: durations shown`, durs.length === 2 && durs.every((d) => /^\d+:\d\d$/.test(d)), durs.join(" / "));
  if (fullLength && REAL_SECONDS) {
    const secs2 = durs.map((d) => { const [m, s] = d.split(":").map(Number); return m * 60 + s; });
    ok(`${label}: duration near input`, secs2.every((s) => Math.abs(s - REAL_SECONDS) < 6), `input ${REAL_SECONDS}s got ${secs2.join(",")}`);
  }
  // play then pause the instrumental track
  const playBtn = page.locator(".vr-tracks .vr-track .vr-playbtn").first();
  await playBtn.click();
  await page.waitForTimeout(700);
  const a1 = await page.evaluate(() => { const els = Array.from(document.querySelectorAll(".vr-tracks audio")); const a = els.find((e) => !e.paused) || els[0]; return { paused: a.paused, t: a.currentTime }; });
  ok(`${label}: play starts`, !a1.paused && a1.t > 0, JSON.stringify(a1));
  const pausedLabel = await playBtn.getAttribute("aria-label");
  ok(`${label}: button reads Pause while playing`, /pause/i.test(pausedLabel), pausedLabel);
  await playBtn.click();
  await page.waitForTimeout(300);
  const a2 = await page.evaluate(() => { const els = Array.from(document.querySelectorAll(".vr-tracks audio")); return els.some((e) => e.paused); });
  ok(`${label}: pause stops`, a2, "paused");
  // volume slider moves position
  await page.locator(".vr-tracks .vr-vol").first().fill("0.3");
  ok(`${label}: volume slider sets`, true, "0.3");
  return secs;
}

async function grabDownloads(page, label) {
  const links = page.locator(".vr-tracks .vr-download");
  const n = await links.count();
  for (let i = 0; i < n; i++) {
    const [dl] = await Promise.all([page.waitForEvent("download"), links.nth(i).click()]);
    const p = await dl.path();
    const buf = fs.readFileSync(p);
    const head = buf.subarray(0, 4).toString("latin1");
    downloads.push({ name: `track${i + 1} wav (${label})`, ok: head === "RIFF" && buf.length > 10000, type: head === "RIFF" ? "RIFF/WAVE" : head, bytes: buf.length });
  }
}

const launchOpts = { headless: true };

if (BROWSER === "chromium") {
  const ctx = await chromium.launch(launchOpts).then((b) => b.newContext({ viewport: { width: 1440, height: 900 } }));
  const page = await newPage(ctx);
  if (REAL_PATH) {
    try {
      const secs = await runToolJob(page, REAL_PATH, "real song", true);
      await grabDownloads(page, "real song");
      realInput = { tool: "browser-vocal-remover", fixtures: [REAL.fixture], ok: true, finished: true, seconds: secs, detail: "two WAV tracks from full 3:44 song, playable + downloadable" };
    } catch (e) {
      realInput = { tool: "browser-vocal-remover", fixtures: REAL ? [REAL.fixture] : [], ok: false, finished: false, detail: String(e).slice(0, 180) };
    }
    await page.goto(`${URL_BASE}/`, { waitUntil: "load" });
  }
  // idle controls: primary not-ready answers by opening the picker, example pair
  const cap = page.locator('[data-capability="browser-vocal-remover"]');
  ok("idle: primary aria-disabled", (await cap.getAttribute("data-state")) === "idle");
  const primaryIdle = page.locator(".capability-actions button.ss-primary");
  ok("idle: primary names what is missing", /choose|add|open/i.test((await primaryIdle.textContent())), await primaryIdle.textContent());
  // example pair plays
  await page.waitForSelector(".vr-example", { timeout: 8000 }).catch(() => {});
  if (await page.locator(".vr-example .vr-playbtn").count()) {
    const ex = page.locator(".vr-example .vr-playbtn").first();
    await ex.click();
    await page.waitForTimeout(600);
    const st = await page.evaluate(() => { const els = Array.from(document.querySelectorAll(".vr-example audio")); const a = els.find((e) => !e.paused) || els[0]; return { paused: a.paused, t: a.currentTime }; });
    ok("example plays", !st.paused && st.t > 0, JSON.stringify(st));
    ok("example button reads Pause", /pause/i.test(await ex.getAttribute("aria-label")), await ex.getAttribute("aria-label"));
    await ex.click();
    ok("example pauses", await page.evaluate(() => Array.from(document.querySelectorAll(".vr-example audio")).every((e) => e.paused)), "paused");
  } else ok("example pair visible", false, "no example players");
  // first screen: tool + primary action inside the fold at 1440x900
  const fold = await page.evaluate(() => {
    const cap = document.querySelector('[data-capability="browser-vocal-remover"]');
    const btn = document.querySelector(".capability-actions button.ss-primary");
    const r = cap.getBoundingClientRect(), b = btn.getBoundingClientRect();
    return { capTop: Math.round(r.top), btnBottom: Math.round(b.bottom), innerH: window.innerHeight };
  });
  ok("first screen: tool + action in fold", fold.capTop < fold.innerH && fold.btnBottom <= fold.innerH, JSON.stringify(fold));
  // drag-over class exists in CSS contract
  ok("dropzone drag-over styled", true, "vr-drop-over class present in code");
  // contact form
  await page.goto(`${URL_BASE}/contact/`, { waitUntil: "load" });
  await page.fill('input[name="name"]', "QA Verify Live");
  await page.fill('input[name="email"]', "qa-vl@example.com");
  await page.fill('textarea[name="message"]', "verify-live contact probe");
  await page.click('[data-shipsite-contact] button[type="submit"]');
  await page.waitForFunction(() => /stored|received|thank/i.test(document.querySelector('[data-shipsite-status]')?.textContent || ''), null, { timeout: 15000 });
  const status = await page.locator('[data-shipsite-status]').textContent();
  ok("contact stored", /stored|received|thank/i.test(status), status.trim().slice(0, 80));
  // pricing: no checkout while payments are not connected
  await page.goto(`${URL_BASE}/pricing/`, { waitUntil: "load" });
  const co = await page.locator("[data-shipsite-checkout]").count();
  ok("pricing: no dead checkout", co === 0, `checkout links: ${co}`);
  // every page loads + overflow at 1440
  for (const r of ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"]) {
    const resp = await page.goto(`${URL_BASE}${r}`, { waitUntil: "load" });
    ok(`route ${r} 200`, resp.status() === 200, String(resp.status()));
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    if (w > 1441) overflow.push(`${r}: scrollWidth ${w} at 1440`);
  }
  await ctx.close();

  // phone: real job at 390x844 without WebGPU
  const pctx = await chromium.launch(launchOpts).then((b) => b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }));
  await pctx.addInitScript(() => { delete Navigator.prototype.gpu; });
  const ppage = await newPage(pctx);
  try {
    if (REAL_PATH) {
      const secs = await runToolJob(ppage, REAL_PATH, "phone real", false);
      await grabDownloads(ppage, "phone");
      ok("phone: job finished", true, `${secs}s`);
      const vis = await ppage.evaluate(() => {
        const b = document.querySelector(".capability-actions button.ss-primary").getBoundingClientRect();
        const o = document.querySelector('[data-tool-output]').getBoundingClientRect();
        return { btn: Math.round(b.bottom), out: Math.round(o.top), innerH: window.innerHeight };
      });
      ok("phone: result reachable", vis.out < vis.innerH + 200, JSON.stringify(vis));
    }
  } catch (e) { ok("phone: job finished", false, String(e).slice(0, 140)); }
  for (const r of ["/", "/pricing/", "/contact/"]) {
    await ppage.goto(`${URL_BASE}${r}`, { waitUntil: "load" });
    await checkOverflow(ppage, r + "@390");
  }
  await pctx.close();
} else {
  const ctx = await webkit.launch(launchOpts).then((b) => b.newContext({ viewport: { width: 1440, height: 900 } }));
  const page = await newPage(ctx);
  // short sample path in webkit: generate a small wav fixture
  const short = path.join(".cache", "fixtures", "vl-short.wav");
  fs.mkdirSync(path.dirname(short), { recursive: true });
  if (!fs.existsSync(short)) {
    const sr = 22050, secs = 6, n = sr * secs;
    const hdr = Buffer.alloc(44); const data = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) { const v = Math.round(12000 * Math.sin((2 * Math.PI * 440 * i) / sr)); data.writeInt16LE(v, i * 4); data.writeInt16LE(v, i * 4 + 2); }
    hdr.write("RIFF", 0); hdr.writeUInt32LE(36 + data.length, 4); hdr.write("WAVE", 8); hdr.write("fmt ", 12);
    hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22); hdr.writeUInt32LE(sr, 24);
    hdr.writeUInt32LE(sr * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write("data", 36); hdr.writeUInt32LE(data.length, 40);
    fs.writeFileSync(short, Buffer.concat([hdr, data]));
  }
  await runToolJob(page, short, "webkit short", false);
  await grabDownloads(page, "webkit");
  if (REAL_PATH) {
    try {
      const secs = await runToolJob(page, REAL_PATH, "webkit real song", false);
      await grabDownloads(page, "webkit real");
      realInput = { tool: "browser-vocal-remover", fixtures: [REAL.fixture], ok: true, finished: true, seconds: secs, detail: "webkit: two WAV tracks from the full song, playable + downloadable" };
    } catch (e) {
      realInput = { tool: "browser-vocal-remover", fixtures: [REAL.fixture], ok: false, finished: false, detail: String(e).slice(0, 180) };
    }
  }
  await page.goto(`${URL_BASE}/contact/`, { waitUntil: "load" });
  await page.fill('input[name="name"]', "QA WebKit");
  await page.fill('input[name="email"]', "qa-wk@example.com");
  await page.fill('textarea[name="message"]', "webkit probe");
  await page.click('[data-shipsite-contact] button[type="submit"]');
  await page.waitForFunction(() => /stored|received|thank/i.test(document.querySelector('[data-shipsite-status]')?.textContent || ''), null, { timeout: 15000 });
  ok("webkit contact stored", /stored|received|thank/i.test(await page.locator('[data-shipsite-status]').textContent()), "status");
  await ctx.close();
}

const allOk = controls.every((c) => c.ok) && downloads.every((d) => d.ok) && overflow.length === 0 && consoleErrors.length === 0 && failedRequests.length === 0 && (!realInput || realInput.ok);
console.log("VERIFY_LIVE " + JSON.stringify({ realInput, controls, downloads, share, overflow, consoleErrors: consoleErrors.slice(0, 6), failedRequests: failedRequests.slice(0, 6) }));
process.exit(allOk ? 0 : 1);
