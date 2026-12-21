import type { ReactNode } from "react";
import { inlineMd } from "@/lib/inline-md";
import type { PageSection } from "@/lib/content";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

type Cta = { label: string; href: string; primary?: boolean };

/**
 * Shared shell for the tool pages: the tool first under one headline
 * line, then the page's approved sections in content order, FAQ last.
 * children replace the default tool when a page embeds the same tool lower
 * down (the ringtone guide's #tool section).
 */
export default function ToolPage({
  content,
  config,
  route,
  tool,
  children,
}: NativeRouteProps & { tool?: ReactNode; children?: ReactNode }) {
  const sections: PageSection[] = content.sections ?? [];
  const selfPath = route.path ?? "";
  // A CTA that points at this very page scrolls back to the tool instead of
  // reloading it.
  const ctas: Cta[] = (content.ctas ?? []).map((cta) => ({
    ...cta,
    href: cta.href === selfPath ? "#tool" : cta.href,
  }));
  // The page's last action uses the tool's own verb, not a second offer.
  const closeByRoute: Record<string, { verb: string; line: string }> = {
    "/vocal-remover/": { verb: "Open a song first", line: "Open a song and remove the vocals in the browser." },
    "/pitch-changer/": { verb: "Choose a song first", line: "Choose a song and change the pitch in the browser." },
    "/speed-changer/": { verb: "Choose a song first", line: "Choose a song and change the speed in the browser." },
    "/mp3-cutter/": { verb: "Choose a file first", line: "Choose a file and cut it in the browser." },
    "/audio-converter/": { verb: "Choose a file first", line: "Choose a file and convert it in the browser." },
    "/audio-joiner/": { verb: "Add at least two files", line: "Add your files and merge them in the browser." },
    "/extract-audio-from-video/": { verb: "Choose a video first", line: "Choose a video and extract the audio in the browser." },
    "/noise-remover/": { verb: "Choose a file first", line: "Choose a file and remove the noise in the browser." },
    "/how-to-make-a-ringtone/": { verb: "Choose a file first", line: "Choose a file and cut a ringtone in the browser." },
  };
  const close = closeByRoute[selfPath] ?? { verb: "Open a song first", line: "Open a song and start in the browser." };
  const closeVerb = close.verb;
  const closeLine = close.line;

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <section className="tool-stage" id="tool" aria-labelledby="page-title">
          <h1 id="page-title" className="stage-title">{content.h1}</h1>
          {children ?? tool}
          {content.heroText ? <p className="stage-intro">{inlineMd(content.heroText)}</p> : null}
        </section>

        {sections.map((section) => (
          <section className="page-section" id={section.id} key={section.id}>
            <div className="section-inner">
              <h2>{section.title}</h2>
              {"steps" in section && section.steps ? (
                <>
                  <p className="section-lede">{inlineMd(section.body)}</p>
                  <ol className="step-grid">
                    {section.steps.map((step) => (
                      <li key={step.title}>
                        <h3>{step.title}</h3>
                        <p>{inlineMd(step.body)}</p>
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <>
                  <p className="section-lede">{inlineMd(section.body)}</p>
                  {"items" in section && section.items ? (
                    <ul className="point-list">
                      {section.items.map((item) => (
                        <li key={item.title.slice(0, 40)}>
                          <strong>{item.title}</strong>
                          {item.body ? <span>{inlineMd(item.body)}</span> : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {"table" in section && section.table ? (
                    <div className="ss-scroll">
                      <table className="data-table">
                        {section.table.caption ? <caption>{section.table.caption}</caption> : null}
                        <thead>
                          <tr>
                            {section.table.columns.map((col) => (
                              <th key={col} scope="col">{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {section.table.rows.map((row) => (
                            <tr key={row.cells.join("|")}>
                              {row.cells.map((cell, i) => (
                                <td key={i}>{inlineMd(cell)}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </section>
        ))}

        {(content.faq ?? []).length > 0 ? (
          <section className="page-section" id="faq">
            <div className="section-inner">
              <h2>Frequently asked questions</h2>
              <div className="faq-list">
                {(content.faq ?? []).map((item: { question: string; answer: string }) => (
                  <details key={item.question}>
                    <summary>{item.question}</summary>
                    <p>{inlineMd(item.answer)}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        <section className="page-section closing-band" id="start">
          <div className="section-inner">
            <p className="closing-line">{closeLine}</p>
            <div className="cta-row">
              <a className="btn btn-primary" href="#tool">{closeVerb}</a>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
