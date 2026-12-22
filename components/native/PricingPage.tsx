import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { inlineMd } from "@/lib/inline-md";
import type { NativeRouteProps } from "./registry";

type FaqItem = { question: string; answer: string };

// The pricing page: the approved sections in content order — the plans lead,
// the comparison table, then billing questions with the page's FAQ.
export default function PricingPage({ content, config }: NativeRouteProps) {
  const faq = (content.faq ?? []) as FaqItem[];

  return (
    <>
      <SiteHeader config={config} />
      <main id="main" className="page-main">
        <div className="reading-column">
          <h1>{content.h1}</h1>
          <p className="page-lede">{inlineMd(content.heroText)}</p>
          {content.sections.map((section) => (
            <section className="page-section" id={section.id} key={section.id}>
              <h2>{section.title}</h2>
              {section.body && <p>{inlineMd(section.body)}</p>}
              {"items" in section && section.items && (
                <ul className="points-list">
                  {section.items.map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong> — {item.body}
                    </li>
                  ))}
                </ul>
              )}
              {"table" in section && section.table && (
                <div className="ss-scroll">
                  <table className="data-table">
                    <caption>{section.table.caption}</caption>
                    <thead>
                      <tr>
                        <th scope="col" aria-label="Feature" />
                        {section.table.columns.map((cell) => (
                          <th key={cell} scope="col">{cell}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row) => (
                        <tr key={row.recordKey ?? row.cells[0]}>
                          <th scope="row">{row.cells[0]}</th>
                          {row.cells.slice(1).map((cell, index) => (
                            <td key={index}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {section.id === "faq" && faq.length > 0 && (
                <div className="faq-list">
                  {faq.map((item) => (
                    <details key={item.question}>
                      <summary>{item.question}</summary>
                      <p>{inlineMd(item.answer)}</p>
                    </details>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
