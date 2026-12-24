# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-20 · This site is positioned as a collection of free music tools, not a single vocal remover: frame chrome/footer copy that way (owner, 2026-12). — why: Owner verbatim: 「我想做的是音乐工具集合站，不是单纯的vocal remover」 (orq_r35dq08ee4). (from run_ba0603ef-05a)
- 2026-12-20 · Owner positions this site as a music tools collection, not a single vocal remover site; collection framing lives in the footer line ("A collection of free music tools… the vocal remover is the first") and future tool pag — why: Owner 2026-12: 「我想做的是音乐工具集合站，不是单纯的vocal remover」 — approved copy keeps the vocal-remover routes, so the collection identity is carried by the site's own chrome copy. (from run_ba0603ef-05a)

## Open issues
- 2026-12-24 · 设计阶段首页首屏 render_draft 仍因站长未开 Cloudflare 浏览器失败（同 2026-12-24 open issue）；草稿已提交并通过 self_check 不可用时的替代验证（契约 check_design ok:true、HTML/CSS 静态自查清单通过）。首屏视觉真机验证仍未闭环，构建/修复轮开工时先重试 render_draft。 — why: owner_browser_unavailable:cloud_browser_held 连续第四次阻断，属环境非草稿缺陷；契约已 ok:true 可交付构建。 (from run_bd2e8756-9da-design)
- 2026-12-24 · 设计阶段 render_draft 因站长未开 Cloudflare 浏览器（cloud_browser_held）连续三次失败：首页首屏从未渲染验证。契约已过 check_design、草稿已过 self_check。下一轮（构建/修复）开工时先试一次 render_draft；可用则补验首屏三态（arrival/working/done）。 — why: 三次 owner_browser_unavailable 均为环境阻断非草稿缺陷；首屏视觉未经真机验证是唯一未闭环项。 (from run_3b2afa36-46d-design)

## Lessons
- 2026-12-23 · Camelot codes follow the circle of fifths, not semitone order: MAJOR_CAMELOT by pc = ["8B","3B","10B","5B","12B","7B","2B","9B","4B","11B","6B","1B"], MINOR_CAMELOT = ["5A","12A","7A","2A","9A","4A","11A","6A","1A","8A", — why: Old tables in lib/audio-dsp.ts had 6 wrong majors and pc 9/11 swapped in minor, breaking the "To mix in" advice on the key-finder; verified against mixedinkey.com/harmonic-mixing-guide/ and /camelot-wheel/. (from run_1e142f76-10b)
- 2026-12-23 · Key detection: harmonic deconvolution must subtract from the raw chroma of the previous iteration (next[k]=max(0,chroma[k]−0.5·prev[(k+5)%12]−0.3·prev[(k+8)%12]), 6 iters, then normalize) — using the already-subtracted a — why: Turn 5–6 repair: the compounded-base bug made C major read as G major; fixed variant passes the 8/8 battery (C→8B, G→9B, Am→8A, F→7B) in .cache/kb.mjs. (from run_1e142f76-10b)
- 2026-12-23 · 工具卡的琥珀电平刻度条必须用逐格 span 标记绘制，CSS 里不得用 repeating-linear-gradient 画刻度——平台设计探针把一切渐变填充记为 design-tell。 — why: 本次首页草稿用 repeating-linear-gradient 画 VU 刻度条，命中"no gradient fills"系统禁项。 (from run_a8b932fc-0ca-design)
- 2026-12-20 · 深底工具站的状态部件必须用 html[data-state] 互斥显示（默认只显示 idle 部件），且结果入场 keyframes 要绑在 data-state="done" 的作用域下；面板分层只靠填充色阶（#17121a→#221b28→#2a2230），页眉/区块/页脚不画 hairline 分隔，否则 design-tell 检查失败。 — why: 本站首页首屏渲染实测：无 data-state 时所有 moment 同时可见、入场动画无作用域被判缺失、4 个 1px 描边盒触发 design-tell（t2.6）。 (from run_b0d9b863-6cf-design)
