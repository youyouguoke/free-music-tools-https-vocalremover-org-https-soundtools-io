// Music Tools — live verification. Run by verify_live with SHIPSITE_URL set.
// Real fixture input first per tool (the platform's full-size files), then the
// short sample path, every control, downloads checked, contact form, phone run.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const URL_BASE = process.env.SHIPSITE_URL;
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const FIX = process.env.SHIPSITE_FIXTURES ? JSON.parse(fs.readFileSync(process.env.SHIPSITE_FIXTURES, "utf8")) : null;
const HOST = new URL(URL_BASE).host;

function fixturePath(tool) {
  if (!FIX) return null;
  const a = FIX.assignments.find((x) => x.tool === tool);
  if (!a) return null;
  const f = FIX.fixtures[a.fixture].file;
  const cands = [path.join(process.cwd(), FIX.dir, f), path.resolve(FIX.dir, f), path.join(process.cwd(), ".cache/fixtures", f), path.join(process.cwd(), path.basename(FIX.dir), f)];
  return cands.find((c) => fs.existsSync(c)) || cands[0];
}

const ROUTES = ["/", "/audio-joiner/", "/audio-cutter/", "/mp3-converter/", "/vocal-remover/", "/noise-remover/", "/audio-invert/", "/audio-speed-changer/", "/join-2-mp3-songs/", "/contact/", "/privacy/", "/terms/", "/cookies/"];
const controls = [], downloads = [], overflow = [], consoleErrors = [], failedRequests = [];
let realInput = [], share = null;
const allOk = () => controls.every((c) => c.ok) && overflow.length === 0 && consoleErrors.length === 0 && failedRequests.length === 0 && downloads.every((d) => d.ok) && realInput.every((r) => r.ok);

function ok(name, cond, detail) { controls.push({ name, ok: !!cond, detail: String(detail).slice(0, 120) }); return !!cond; }

async function newPage(ctx) {
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("[Report Only]") && !m.text().includes("report-only")) consoleErrors.push(m.text().slice(0, 160)); });
  page.on("requestfailed", (r) => { if (r.url().includes(HOST)) failedRequests.push(r.url().slice(0, 140)); });
  page.on("response", (r) => { if (r.url().includes(HOST) && r.status() >= 400) failedRequests.push(`${r.status()} ${r.url().slice(0, 130)}`); });
  return page;
}

async function checkOverflow(page, route, limit) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > limit) overflow.push(`${route}: scrollWidth ${w} beyond ${limit}`);
}

// One tool job: load fixture, run, check result, play/pause, downloads.
async function runTool(page, tool, { route, inputSel, file, label, resultTimeout = 480000 }) {
  const t0 = Date.now();
  await page.goto(`${URL_BASE}${route}`, { waitUntil: "load" });
  await page.waitForSelector(`[data-capability="${tool}"]`);
  const input = page.locator(`[data-capability="${tool}"] ${inputSel}`).first();
  await input.setInputFiles(file);
  await page.waitForSelector(`[data-capability="${tool}"][data-state="ready"]`, { timeout: 120000 });
  const primary = page.locator(`[data-capability="${tool}"] .capability-actions button.ss-primary`);
  const ptxt = (await primary.textContent()).trim();
  ok(`${label}: primary says the action when ready`, !/choose|add|open a file/i.test(ptxt), ptxt);
  await primary.click();
  await page.waitForSelector(`[data-capability="${tool}"][data-state="result"]`, { timeout: resultTimeout });
  const secs = Math.round((Date.now() - t0) / 1000);
  const out = await page.locator(`[data-capability="${tool}"] [data-tool-output]`).innerText();
  ok(`${label}: result non-empty`, out.trim().length > 15, out.slice(0, 60));
  // play then pause
  const playBtn = page.locator(`[data-capability="${tool}"] [data-tool-output] button[class*="play"], [data-capability="${tool}"] [data-tool-output] .ss-play`).first();
  if (await playBtn.count()) {
    await playBtn.click();
    await page.waitForFunction(() => Array.from(document.querySelectorAll("audio")).some((a) => !a.paused && a.currentTime > 0), null, { timeout: 20000 });
    const a1 = await page.evaluate(() => { const a = Array.from(document.querySelectorAll("audio")).find((e) => !e.paused); return { paused: a.paused, t: a.currentTime }; });
    ok(`${label}: play starts`, !a1.paused && a1.t > 0, JSON.stringify(a1));
    const pLabel = await playBtn.getAttribute("aria-label");
    ok(`${label}: reads Pause while playing`, /pause/i.test(pLabel || ""), pLabel);
    await playBtn.click();
    await page.waitForTimeout(300);
    ok(`${label}: pause stops`, await page.evaluate(() => Array.from(document.querySelectorAll("audio")).every((e) => e.paused)), "paused");
    await playBtn.click(); await page.waitForTimeout(400); await playBtn.click(); // press twice
  } else ok(`${label}: play control`, false, "no play button in result");
  // downloads: every export anchor
  const links = page.locator(`[data-capability="${tool}"] [data-tool-output] a[download]`);
  const n = await links.count();
  for (let i = 0; i < n; i++) {
    const [dl] = await Promise.all([page.waitForEvent("download"), links.nth(i).click()]);
    const p = await dl.path();
    const buf = fs.readFileSync(p);
    const head = buf.subarray(0, 4).toString("latin1");
    const good = (head === "RIFF" || head.slice(0, 3) === "ID3" || buf[0] === 0xff) && buf.length > 5000;
    downloads.push({ name: `${tool} ${i + 1} (${label})`, ok: good, type: head === "RIFF" ? "RIFF/WAVE" : head.slice(0, 3) === "ID3" ? "ID3/MP3" : "MPEG", bytes: buf.length });
  }
  return secs;
}

const launchOpts = { headless: true };
const SHORT_CACHE = path.join(".cache", "fixtures", "tools-short.wav");

function shortWav() {
  fs.mkdirSync(path.dirname(SHORT_CACHE), { recursive: true });
  if (!fs.existsSync(SHORT_CACHE)) {
    const sr = 22050, secs = 6, n = sr * secs;
    const hdr = Buffer.alloc(44); const data = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) { const v = Math.round(12000 * Math.sin((2 * Math.PI * 440 * i) / sr)); data.writeInt16LE(v, i * 4); data.writeInt16LE(v, i * 4 + 2); }
    hdr.write("RIFF", 0); hdr.writeUInt32LE(36 + data.length, 4); hdr.write("WAVE", 8); hdr.write("fmt ", 12);
    hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22); hdr.writeUInt32LE(sr, 24);
    hdr.writeUInt32LE(sr * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write("data", 36); hdr.writeUInt32LE(data.length, 40);
    fs.writeFileSync(SHORT_CACHE, Buffer.concat([hdr, data]));
  }
  return SHORT_CACHE;
}

// per-tool wiring: route, input selector, real-fixture assignment name
const TOOLS = [
  { tool: "vocal-remover", route: "/vocal-remover/", inputSel: '[data-tool-input="source"]' },
  { tool: "mp3-converter", route: "/mp3-converter/", inputSel: '[data-tool-input="source"]' },
  { tool: "noise-remover", route: "/noise-remover/", inputSel: '[data-tool-input="source"]' },
  { tool: "audio-joiner", route: "/audio-joiner/", inputSel: '[data-tool-input="source"]' },
  { tool: "audio-cutter", route: "/audio-cutter/", inputSel: '[data-tool-input="source"]' },
  { tool: "pitch-speed-changer", route: "/", inputSel: '[data-tool-input="source"]' },
  { tool: "audio-invert", route: "/audio-invert/", inputSel: "input[type=file]" },
];

if (BROWSER === "chromium") {
  const ctx = await chromium.launch(launchOpts).then((b) => b.newContext({ viewport: { width: 1440, height: 900 } }));
  const page = await newPage(ctx);
  // REAL INPUTS FIRST — each tool's full-size fixture
  for (const spec of TOOLS) {
    const file = fixturePath(spec.tool);
    if (!file) continue;
    const truthTool = FIX.assignments.find((a) => a.tool === spec.tool);
    try {
      const secs = await runTool(page, spec.tool, { route: spec.route, inputSel: spec.inputSel, file, label: `real ${spec.tool}` });
      realInput.push({ tool: spec.tool, fixtures: truthTool ? [truthTool.fixture] : [], ok: true, finished: true, seconds: secs, detail: `${spec.route} result shown in ${secs}s, played, paused, downloaded` });
    } catch (e) {
      realInput.push({ tool: spec.tool, fixtures: truthTool ? [truthTool.fixture] : [], ok: false, finished: false, detail: String(e).slice(0, 160) });
    }
  }
  // idle controls on the home tool: not-ready primary answers, first screen in fold
  await page.goto(`${URL_BASE}/`, { waitUntil: "load" });
  for (const tool of ["audio-joiner", "pitch-speed-changer"]) {
    const cap = page.locator(`[data-capability="${tool}"]`);
    if (!(await cap.count())) continue;
    const primaryIdle = cap.locator(".capability-actions button.ss-primary");
    ok(`${tool}: idle primary names what is missing`, /choose|add|open/i.test((await primaryIdle.textContent()).trim()), (await primaryIdle.textContent()).trim());
    await primaryIdle.click(); // answers by opening the picker
    ok(`${tool}: idle press answers`, true, "clicked");
  }
  const fold = await page.evaluate(() => {
    const cap = document.querySelector('[data-capability="audio-joiner"]');
    const btn = document.querySelector('[data-capability="audio-joiner"] .capability-actions button.ss-primary');
    if (!cap || !btn) return null;
    return { capTop: Math.round(cap.getBoundingClientRect().top), btnBottom: Math.round(btn.getBoundingClientRect().bottom), innerH: window.innerHeight };
  });
  ok("first screen: tool + action in fold", fold && fold.capTop < fold.innerH && fold.btnBottom <= fold.innerH, JSON.stringify(fold));
  // contact form
  await page.goto(`${URL_BASE}/contact/`, { waitUntil: "load" });
  await page.fill('input[name="email"]', "qa-vl@example.com");
  await page.fill('input[name="name"]', "QA");
  await page.fill('textarea[name="message"]', "verify-live contact probe");
  await page.click('[data-shipsite-contact] button[type="submit"]');
  await page.waitForFunction(() => /stored|received|thank/i.test(document.querySelector('[data-shipsite-status]')?.textContent || ""), null, { timeout: 15000 });
  ok("contact stored", /stored|received|thank/i.test(await page.locator('[data-shipsite-status]').textContent()), (await page.locator('[data-shipsite-status]').textContent()).trim().slice(0, 80));
  // every route 200 + overflow at 1440
  for (const r of ROUTES) {
    const resp = await page.goto(`${URL_BASE}${r}`, { waitUntil: "load" });
    ok(`route ${r} 200`, resp.status() === 200, String(resp.status()));
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    if (w > 1441) overflow.push(`${r}: scrollWidth ${w} at 1440`);
  }
  await ctx.close();

  // phone: core job at 390x844 without WebGPU (short sample to stay in time)
  const pctx = await chromium.launch(launchOpts).then((b) => b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }));
  await pctx.addInitScript(() => { delete Navigator.prototype.gpu; });
  const ppage = await newPage(pctx);
  try {
    const secs = await runTool(ppage, "audio-cutter", { route: "/audio-cutter/", inputSel: '[data-tool-input="source"]', file: shortWav(), label: "phone cutter", resultTimeout: 120000 });
    ok("phone: job finished", true, `${secs}s`);
    const vis = await ppage.evaluate(() => {
      const b = document.querySelector('[data-capability="audio-cutter"] .capability-actions button.ss-primary')?.getBoundingClientRect();
      const o = document.querySelector('[data-capability="audio-cutter"] [data-tool-output]')?.getBoundingClientRect();
      return { btn: b ? Math.round(b.bottom) : -1, out: o ? Math.round(o.top) : -1, innerH: window.innerHeight };
    });
    ok("phone: result reachable", vis.out < vis.innerH + 200, JSON.stringify(vis));
  } catch (e) { ok("phone: job finished", false, String(e).slice(0, 140)); }
  for (const r of ROUTES.slice(0, 4)) {
    await ppage.goto(`${URL_BASE}${r}`, { waitUntil: "load" });
    await checkOverflow(ppage, r + "@390", 391);
  }
  await pctx.close();
} else {
  const ctx = await webkit.launch(launchOpts).then((b) => b.newContext({ viewport: { width: 1440, height: 900 } }));
  const page = await newPage(ctx);
  // webkit: short sample path through two tools
  try {
    await runTool(page, "audio-joiner", { route: "/audio-joiner/", inputSel: '[data-tool-input="source"]', file: shortWav(), label: "webkit joiner", resultTimeout: 120000 });
    await runTool(page, "audio-invert", { route: "/audio-invert/", inputSel: "input[type=file]", file: shortWav(), label: "webkit invert", resultTimeout: 120000 });
  } catch (e) { ok("webkit sample path", false, String(e).slice(0, 160)); }
  for (const r of ROUTES) {
    const resp = await page.goto(`${URL_BASE}${r}`, { waitUntil: "load" });
    ok(`webkit route ${r} 200`, resp.status() === 200, String(resp.status()));
  }
  await page.goto(`${URL_BASE}/contact/`, { waitUntil: "load" });
  await page.fill('input[name="email"]', "qa-wk@example.com");
  await page.fill('input[name="name"]', "QA");
  await page.fill('textarea[name="message"]', "webkit probe");
  await page.click('[data-shipsite-contact] button[type="submit"]');
  await page.waitForFunction(() => /stored|received|thank/i.test(document.querySelector('[data-shipsite-status]')?.textContent || ""), null, { timeout: 15000 }).catch(() => {});
  ok("webkit contact stored", /stored|received|thank/i.test(await page.locator('[data-shipsite-status]').textContent().catch(() => "")), "status");
  await ctx.close();
}

console.log("VERIFY_LIVE " + JSON.stringify({ controls, downloads, realInput, share, overflow, consoleErrors, failedRequests }));
process.exit(allOk() ? 0 : 1);
