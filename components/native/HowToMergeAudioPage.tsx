// The how-to guide pages are content, not tools: the same header, footer,
// type and section components as the tool pages, the approved copy rendered
// as it is, and links into the tools where the reader is ready to try.
// Equal-width cards carry the gallery-like item lists.

import { inlineMd, inlineMdBlocks } from "@/lib/inline-md";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

export default function HowToMergeAudioPage({ content, config }: NativeRouteProps) {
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
            <p className="stage-intro">{inlineMd(content.heroText)}</p>
            {content.ctas ? (
              <p className="home-start-inner">
                {content.ctas.map((cta) => (
                  <a
                    key={cta.href}
                    className={cta.primary ? "ss-primary home-start-cta" : "text-link home-start-cta"}
                    href={cta.href}
                  >
                    {cta.label}
                  </a>
                ))}
              </p>
            ) : null}
          </div>
        </section>

        <article className="page-article">
          {content.sections.map((section) => {
            const headingId = `${section.id}-title`;
            const items = "items" in section ? section.items : undefined;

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
                      <div className="section-lede">{inlineMdBlocks(section.body)}</div>
                    ) : null}
                    {items ? (
                      <ul className="ss-cards" data-columns="3">
                        {items.map((item) => (
                          <li className="point-card" key={item.title}>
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
                  <h2 id="faq-title">Questions about merging audio files</h2>
                  <div className="faq-list">
                    {faq.map((item) => (
                      <details key={item.question}>
                        <summary>{item.question}</summary>
                        <p>{inlineMd(item.answer)}</p>
                      </details>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          ) : null}
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
