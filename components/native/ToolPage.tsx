import type { ReactNode } from "react";
import { inlineMd } from "@/lib/inline-md";
import type { PageSection } from "@/lib/content";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

type Cta = { label: string; href: string; primary?: boolean };

type Section = {
  id: string;
  title: string;
  body: string;
  steps?: { title: string; body: string }[];
  table?: { caption?: string; columns: string[]; rows: { cells: string[]; status?: string; recordKey?: string; observedAt?: string }[] }[];
};

/**
 * Shared shell for the eight tool pages: the tool first under one headline
 * line, then the page's approved sections in content order, FAQ last.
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

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <section className="tool-stage" id="tool" aria-labelledby="page-title">
          <h1 id="page-title" className="stage-title">{content.h1}</h1>
          {tool ?? children}
          <p className="stage-intro">{inlineMd(content.heroText)}</p>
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

        {ctas.length > 0 ? (
          <section className="page-section closing-band" id="start">
            <div className="section-inner">
              <h2>Ready when your file is</h2>
              <div className="cta-row">
                {ctas.map((cta) =>
                  cta.primary ? (
                    <a className="btn btn-primary" key={cta.href} href={cta.href}>{cta.label}</a>
                  ) : (
                    <a className="btn btn-ghost" key={cta.href} href={cta.href}>{cta.label}</a>
                  ),
                )}
              </div>
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
