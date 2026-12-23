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
_(none yet)_

## Lessons
- 2026-12-23 · 工具卡的琥珀电平刻度条必须用逐格 span 标记绘制，CSS 里不得用 repeating-linear-gradient 画刻度——平台设计探针把一切渐变填充记为 design-tell。 — why: 本次首页草稿用 repeating-linear-gradient 画 VU 刻度条，命中"no gradient fills"系统禁项。 (from run_a8b932fc-0ca-design)
- 2026-12-20 · 深底工具站的状态部件必须用 html[data-state] 互斥显示（默认只显示 idle 部件），且结果入场 keyframes 要绑在 data-state="done" 的作用域下；面板分层只靠填充色阶（#17121a→#221b28→#2a2230），页眉/区块/页脚不画 hairline 分隔，否则 design-tell 检查失败。 — why: 本站首页首屏渲染实测：无 data-state 时所有 moment 同时可见、入场动画无作用域被判缺失、4 个 1px 描边盒触发 design-tell（t2.6）。 (from run_b0d9b863-6cf-design)
