// The tool pages (audio-joiner, audio-cutter, mp3-converter, vocal-remover)
// are drawn alike by the plan: one compact title line, the tool itself on the
// first screen, the worked sections below it in the approved order, the FAQ
// last and one action back at the tool. Each route keeps its own component
// file that hands this shell its tool.

import { Fragment, type ReactNode } from "react";

import { inlineMd } from "@/lib/inline-md";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

export default function ToolPage({
  content,
  config,
  tool,
}: Omit<NativeRouteProps, "route"> & { tool?: ReactNode }) {
  const t = uiStringsFor(config.language);
  const faq: ReadonlyArray<{ question: string; answer: string }> = content.faq ?? [];

  return (
    <>
      <SiteHeader config={config} />
      <main id="main" className="page-main">
        <section className="tool-stage" aria-labelledby="page-title">
          <div className="ss-container">
            <h1 id="page-title" className="stage-title">
              {content.h1}
            </h1>
            {tool}
            <p className="stage-intro">{inlineMd(content.heroText)}</p>
          </div>
        </section>

        <article className="page-article">
        {content.sections.map((section) => {
          const table = "table" in section ? section.table : undefined;
          const items = "items" in section ? section.items : undefined;
          const steps = "steps" in section ? section.steps : undefined;
          const headingId = `${section.id}-title`;

          // The FAQ section is rendered once, below, from content.faq; a
          // content section with the same id would duplicate its heading ID.
          if (section.id === "faq") return null;

          return (
            <section
              className="page-section"
              id={section.id}
              key={section.id}
              aria-labelledby={headingId}
            >
              <div className="ss-container">
                <div className="section-inner">
                  <h2 id={headingId}>{section.title}</h2>
                  {"body" in section && section.body ? (
                    <p className="section-lede">{inlineMd(section.body)}</p>
                  ) : null}
                  {steps ? (
                    <ol className="how-steps">
                      {steps.map((step) => (
                        <li key={step.title}>
                          <h3>{step.title}</h3>
                          <p>{inlineMd(step.body)}</p>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {table ? (
                    <Fragment key={table.caption}>
                      {table.lastCheckedAt ? (
                        <p className="table-checked">
                          Checked{" "}
                          <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
                        </p>
                      ) : null}
                      <div className="ss-scroll">
                        <table className="data-table">
                          <caption>{table.caption}</caption>
                          <thead>
                            <tr>
                              {table.columns.map((column) => (
                                <th scope="col" key={column}>
                                  {column}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {table.rows.map((row) => (
                              <tr key={row.cells.join("|")}>
                                {row.cells.map((cell, i) => (
                                  <td key={i}>{inlineMd(cell)}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </Fragment>
                  ) : null}
                  {items ? (
                    <ul className="points-list">
                      {items.map((item) => (
                        <li key={item.title}>
                          <h3>{item.title}</h3>
                          <p>{inlineMd(item.body)}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </section>
          );
        })}

        {faq.length > 0 ? (
          <section className="page-section" id="faq" aria-labelledby="faq-title">
            <div className="ss-container">
              <div className="section-inner">
                <h2 id="faq-title">
                  {content.sections.find((s) => s.id === "faq")?.title ?? t.faqTitle}
                </h2>
                {content.sections.find((s) => s.id === "faq")?.body ? (
                  <p className="section-lede">
                    {content.sections.find((s) => s.id === "faq")?.body}
                  </p>
                ) : null}
                <div className="faq-list">
                  {faq.map((item) => (
                    <details key={item.question}>
                      <summary>{item.question}</summary>
                      <p>{inlineMd(item.answer)}</p>
                    </details>
                  ))}
                </div>
                {tool ? (
                  <p className="home-end">
                    <a className="text-link" href="#page-title">
                      {t.endAction}
                    </a>
                  </p>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}
        </article>

        {content.ctas && (faq.length === 0 || !tool) ? (
          <section className="page-section home-start" id="start">
            <div className="ss-container">
              <div className="home-start-inner">
                {content.ctas.map((cta) => (
                  <a
                    key={cta.href}
                    className={cta.primary ? "ss-primary home-start-cta" : "text-link home-start-cta"}
                    href={cta.href}
                  >
                    {cta.label}
                  </a>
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
