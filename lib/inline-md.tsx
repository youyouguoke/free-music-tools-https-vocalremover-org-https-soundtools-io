import type { ReactNode } from "react";

/**
 * Minimal inline markdown for approved copy: links [text](href) and
 * **bold**. Everything else passes through verbatim.
 */
export function inlineMd(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      const href = m[2];
      const external = /^https?:\/\//.test(href);
      out.push(
        <a key={key++} href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {m[1]}
        </a>,
      );
    } else {
      out.push(<strong key={key++}>{m[3]}</strong>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * Block markdown for approved copy: paragraphs plus "- " bullet lines, so a
 * long step description can be structured into a scannable list.
 */
export function inlineMdBlocks(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let bullets: string[] | null = null;
  let key = 0;
  const flush = () => {
    if (bullets && bullets.length > 0) {
      parts.push(
        <ul key={key++} className="point-list">
          {bullets.map((b, i) => (
            <li key={i}>{inlineMd(b)}</li>
          ))}
        </ul>,
      );
    }
    bullets = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("- ")) {
      if (bullets === null) {
        flush();
        bullets = [];
      }
      bullets.push(line.slice(2));
    } else {
      flush();
      if (line) parts.push(<p key={key++}>{inlineMd(line)}</p>);
    }
  }
  flush();
  return parts;
}
