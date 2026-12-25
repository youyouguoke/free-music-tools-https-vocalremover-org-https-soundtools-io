import { inlineMd } from "@/lib/inline-md";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

// The four policy pages (privacy, terms, cookies, refund) are drawn alike by
// the plan: a reading column under the shared header, one section after
// another, each page's own copy. Each page keeps its own component file.
export default function LegalPage({ content, config }: NativeRouteProps) {
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article className="legal-doc">
          <h1>{content.h1}</h1>
          <p className="legal-lede">{inlineMd(content.heroText)}</p>
          {content.sections.map((section) => (
            <section className="legal-section" id={section.id} key={section.id}>
              <h2>{section.title}</h2>
              {"body" in section && section.body ? (
                <p>{inlineMd(section.body)}</p>
              ) : null}
              {"items" in section && section.items ? (
                <ul className="legal-list">
                  {section.items.map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong> — {inlineMd(item.body)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
          {content.faq && content.faq.length > 0 ? (
            <section className="legal-section" id="faq">
              <h2>Questions</h2>
              <div className="faq-list">
                {content.faq.map((item) => (
                  <details key={item.question}>
                    <summary>{item.question}</summary>
                    <p>{inlineMd(item.answer)}</p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
