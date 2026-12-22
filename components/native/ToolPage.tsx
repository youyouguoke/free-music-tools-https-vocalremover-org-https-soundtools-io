import type { ReactNode } from "react";
import { inlineMd, inlineMdBlocks } from "@/lib/inline-md";
import type { PageSection } from "@/lib/content";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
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
  const t = uiStringsFor(config.language);
  const toolVerb =
    route.path === "/mp3-cutter/" ? t.actionCutNotReady
    : route.path === "/pitch-changer/" ? t.actionPitchNotReady
    : route.path === "/audio-converter/" ? t.actionConvertNotReady
    : route.path === "/extract-audio-from-video/" ? t.actionExtractNotReady
    : route.path === "/audio-joiner/" ? t.actionJoinNotReady
    : route.path === "/speed-changer/" ? t.actionSpeedNotReady
    : route.path === "/noise-remover/" ? t.actionNoiseNotReady
    : route.path === "/vocal-remover/" ? t.separateNotReady
    : "";
  // A CTA that points at this very page scrolls back to the tool instead of
  // reloading it. The closing action uses the tool's own idle verb so it reads
  // as the same step, not a second offer.
  const ctas: Cta[] = toolVerb
    ? [{ label: toolVerb, href: "#tool", primary: true }]
    : (content.ctas ?? []).map((cta) => ({
      ...cta,
      href: cta.href === selfPath ? "#tool" : cta.href,
    }));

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
                        {inlineMdBlocks(step.body)}
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <>
                  <p className="section-lede">{inlineMd(section.body)}</p>
                  {section.audios ? (
                    <figure className="example-figure">
                      {section.audios.map((audio) => (
                        <div className="example-audio" key={audio.src}>
                          <strong>{audio.label}</strong>
                          <audio controls preload="none" src={audio.src} />
                        </div>
                      ))}
                      {section.credit ? <figcaption>{inlineMd(section.credit)}</figcaption> : null}
                    </figure>
                  ) : null}
                  {"items" in section && section.items ? (
                    <ul className="point-list">
                      {section.items.map((item) => (
                        <li key={item.title.slice(0, 40)}>
                          <strong>{item.title}</strong>{" — "}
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

        {ctas.length > 0 ? (
          <section className="page-section closing-band" id="start">
            <div className="section-inner">
              <p className="section-lede">Ready to try it? The tool is at the top of this page.</p>
              <div className="cta-row">
                {ctas.filter((cta) => cta.primary).slice(0, 1).map((cta) => (
                  <a className="btn btn-primary" key={cta.href} href={cta.href}>{cta.label}</a>
                ))}
              </div>
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
