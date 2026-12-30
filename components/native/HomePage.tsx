// The tools collection — the plan's home page. The approved copy renders from
// content/home.json in its section order; the joiner owns the first screen,
// the noise reducer runs live under the tool matrix, the other tools are
// their own pages. Chrome, styling and words this page writes itself come
// from the site's design system and lib/ui-strings.

import { inlineMd } from "@/lib/inline-md";
import { formatMessage, uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import JoinerTool from "./JoinerTool";
import PitchSpeedTool from "./PitchSpeedTool";
import type { NativeRouteProps } from "./registry";

// Which page each task-matrix card opens, by the table's tool name.
const CARD_TARGETS: Record<string, string> = {
  "Audio Joiner": "/audio-joiner/",
  "Audio Cutter": "/audio-cutter/",
  "MP3 Converter": "/mp3-converter/",
  "Vocal Reducer": "/vocal-remover/",
  "Audio Inverter": "/audio-invert/",
};

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const faq: ReadonlyArray<{ question: string; answer: string }> = content.faq ?? [];

  return (
    <>
      <SiteHeader config={config} />
      <main id="main" className="page-main">
        {/* The first screen: one compact line, the joiner console, the intro
            right under the tool — nothing else sits above the tool. */}
        <section className="tool-stage" id="tool" aria-labelledby="page-title">
          <div className="ss-container">
            <h1 id="page-title" className="stage-title">
              {content.h1}
            </h1>
            <JoinerTool t={t} />
            <p className="stage-intro">{inlineMd(content.heroText)}</p>
          </div>
        </section>

        {content.sections.map((section) => {
          const table = "table" in section ? section.table : undefined;
          const items = "items" in section ? section.items : undefined;
          const steps = "steps" in section ? section.steps : undefined;
          const headingId = `${section.id}-title`;

          // The FAQ section is rendered once, below, from content.faq; a
          // content section with the same id would duplicate its heading ID.
          if (section.id === "faq") return null;

          if (section.id === "tool-index") {
            return (
              <section className="page-section" id="tool-index" key={section.id} aria-labelledby={headingId}>
                <div className="ss-container">
                  <div className="tools-head">
                    <h2 id={headingId}>{section.title}</h2>
                    <p className="section-lede">{inlineMd(section.body)}</p>
                    {table ? <p className="tool-matrix-caption">{table.caption}</p> : null}
                  </div>
                  {table ? (
                    <div className="tool-matrix">
                      {table.rows.map((row) => {
                        const [name, gives] = row.cells;
                        const href = CARD_TARGETS[name] ?? "#tool-index";
                        return (
                          <a className="tool-card" key={name} href={href}>
                            <span className="tool-card-ticks" aria-hidden="true">
                              {Array.from({ length: 6 }, (_, i) => (
                                <span key={i} className={i < 2 ? "lit" : undefined} />
                              ))}
                            </span>
                            <h3 className="tool-card-name">{name}</h3>
                            <span className="tool-card-gives">{gives}</span>
                            <span className="tool-card-open">{formatMessage(t.openTool, { tool: name })}</span>
                          </a>
                        );
                      })}
                    </div>
                  ) : null}
                  {items ? (
                    <ul className="tool-paths">
                      {items.map((item) => (
                        <li key={item.title}>
                          <h3>{item.title}</h3>
                          <p>{inlineMd(item.body)}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {/* The noise reducer runs live on this page, under the matrix. */}
                  <div className="tool-bench">
                    <PitchSpeedTool t={t} />
                  </div>
                </div>
              </section>
            );
          }

          // Every other section renders as quiet prose, with its lists when
          // the copy carries them. A figure sits beside that prose so the
          // reading column never leaves an empty half.
          const image = "image" in section ? section.image : undefined;
          const prose = (
            <>
              <h2 id={headingId}>{section.title}</h2>
              <p className="section-lede">{inlineMd(section.body)}</p>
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
            </>
          );
          return (
            <section className="page-section" id={section.id} key={section.id} aria-labelledby={headingId}>
              <div className="ss-container">
                {image ? (
                  <div className="section-split">
                    <div className="section-prose">{prose}</div>
                    <figure className="section-figure">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={image.src} alt={image.alt} width={640} height={480} />
                      <figcaption>
                        {image.credit}
                        {image.sourceUrl ? (
                          <>
                            {" "}
                            <a href={image.sourceUrl}>{image.sourceUrl.replace("https://", "").replace("http://", "")}</a>
                          </>
                        ) : null}
                      </figcaption>
                    </figure>
                  </div>
                ) : (
                  <div className="section-inner">{prose}</div>
                )}
              </div>
            </section>
          );
        })}

        {content.ctas?.length ? (
          <section className="page-section home-start" id="start" aria-labelledby="start-title">
            <div className="ss-container">
              <div className="home-start-inner">
                <div>
                  <h2 id="start-title">{t.startTitle ?? content.h1}</h2>
                  <p>{t.startBody ?? ""}</p>
                </div>
                {content.ctas.map((cta) => (
                  <a key={cta.href} className={cta.primary ? "ss-primary home-start-cta" : "text-link home-start-cta"} href={cta.href}>
                    {cta.label}
                  </a>
                ))}
              </div>
            </div>
          </section>
        ) : null}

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
              <p className="home-end">
                <a className="text-link" href="#tool">
                  {t.joinerRun}
                </a>
              </p>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
