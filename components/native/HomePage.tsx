// The tools collection — the plan's home page. The approved copy renders from
// content/home.json in its section order; the six tools are live consoles on
// this page (the vocal remover owns the first screen, the other five sit
// under the task matrix). Chrome, styling and words this page writes itself
// come from the site's design system and lib/ui-strings.

import { inlineMd } from "@/lib/inline-md";
import { formatMessage, uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import BpmFinderTool from "./BpmFinderTool";
import KeyFinderTool from "./KeyFinderTool";
import VocalRemoverTool, { KaraokeMakerTool } from "./SplitterTools";
import { PitchChangerTool, SpeedChangerTool } from "./TempoTools";
import type { ExamplePair } from "./ExampleStrip";
import type { NativeRouteProps } from "./registry";

// The worked example under the remover: a public-domain recording of Maple
// Leaf Rag, with the tool's own separation of it. Shown only while the tool
// is idle — the result area never comes pre-filled.
const EXAMPLE: ExamplePair = {
  original: "/examples/original.wav",
  instrumental: "/examples/instrumental.wav",
  vocals: "/examples/vocals.wav",
  title: "Maple Leaf Rag",
  artist: "United States Air Force Band, Strolling Strings",
  license: "public domain",
  source:
    "https://commons.wikimedia.org/wiki/File:Maple_Leaf_Rag_-_United_States_Air_Force_Band.ogg",
};

// Which console each task-matrix card opens, by the table's tool name.
const CARD_TARGETS: Record<string, string> = {
  "Vocal remover": "#vocal-remover",
  "Karaoke maker": "#karaoke-maker",
  "Pitch changer": "#pitch-changer",
  "Song key finder": "#song-key-finder",
  "BPM finder": "#bpm-finder",
  "Audio speed changer": "#audio-speed-changer",
};

const DESK_ALT =
  "A person wearing headphones works at a laptop in a dim room, an audio editing timeline on screen and a MIDI keyboard beside them.";
const DESK_SIZES = "(min-width: 1060px) 440px, 92vw";
const DESK_AVIF =
  "/images/derived/how-it-works-desk.w480.avif 480w, /images/derived/how-it-works-desk.w960.avif 960w, /images/derived/how-it-works-desk.w1440.avif 1440w";
const DESK_WEBP =
  "/images/derived/how-it-works-desk.w480.webp 480w, /images/derived/how-it-works-desk.w960.webp 960w, /images/derived/how-it-works-desk.w1440.webp 1440w";

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const faq: ReadonlyArray<{ question: string; answer: string }> = content.faq ?? [];

  return (
    <>
      <SiteHeader config={config} />
      <main id="main" className="page-main">
        {/* The first screen: one compact line, the remover console, the intro
            right under the tool — nothing else sits above the tool. */}
        <section className="tool-stage" aria-labelledby="page-title">
          <div className="ss-container">
            <h1 id="page-title" className="stage-title">
              {content.h1}
            </h1>
            <VocalRemoverTool t={t} example={EXAMPLE} />
            <p className="stage-intro">{inlineMd(content.heroText)}</p>
          </div>
        </section>

        {content.sections.map((section) => {
          const table = "table" in section ? section.table : undefined;
          const items = "items" in section ? section.items : undefined;
          const steps = "steps" in section ? section.steps : undefined;
          const headingId = `${section.id}-title`;

          if (section.id === "tools") {
            return (
              <section className="page-section" id="tools" key={section.id} aria-labelledby={headingId}>
                <div className="ss-container">
                  <div className="tools-head">
                    <h2 id={headingId}>{section.title}</h2>
                    <p className="section-lede">{inlineMd(section.body)}</p>
                    {table ? <p className="tool-matrix-caption">{table.caption}</p> : null}
                  </div>
                  {table ? (
                    <div className="tool-matrix">
                      {table.rows.map((row) => {
                        const [name, gives, price, runs] = row.cells;
                        return (
                          <a className="tool-card" key={name} href={CARD_TARGETS[name] ?? "#tools"}>
                            <span className="tool-card-ticks" aria-hidden="true">
                              {Array.from({ length: 6 }, (_, i) => (
                                <span key={i} className={i < 2 ? "lit" : undefined} />
                              ))}
                            </span>
                            <h3 className="tool-card-name">{name}</h3>
                            <span className="tool-card-gives">{gives}</span>
                            <span className="tool-card-meta">
                              {price} · {runs}
                            </span>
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
                          <strong>{item.title}</strong> — {inlineMd(item.body)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {/* The rest of the collection runs live on this page, under the matrix. */}
                  <div className="tool-bench">
                    <KaraokeMakerTool t={t} />
                    <div className="tool-bench-pair">
                      <PitchChangerTool t={t} />
                      <SpeedChangerTool t={t} />
                    </div>
                    <div className="tool-bench-pair">
                      <BpmFinderTool t={t} />
                      <KeyFinderTool t={t} />
                    </div>
                  </div>
                </div>
              </section>
            );
          }

          if (section.id === "how-it-works") {
            return (
              <section className="page-section" id="how-it-works" key={section.id} aria-labelledby={headingId}>
                <div className="ss-container how-grid">
                  <div>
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
                  </div>
                  <figure className="how-figure">
                    <picture>
                      <source type="image/avif" srcSet={DESK_AVIF} sizes={DESK_SIZES} />
                      <source type="image/webp" srcSet={DESK_WEBP} sizes={DESK_SIZES} />
                      <img
                        src="/images/how-it-works-desk.png"
                        srcSet={DESK_WEBP}
                        sizes={DESK_SIZES}
                        alt={DESK_ALT}
                        width={1880}
                        height={1253}
                        loading="lazy"
                        decoding="async"
                      />
                    </picture>
                    <figcaption>The song is read and processed in the browser tab, not on a server.</figcaption>
                  </figure>
                </div>
              </section>
            );
          }

          if (section.id === "privacy") {
            return (
              <section className="page-section" id="privacy" key={section.id} aria-labelledby={headingId}>
                <div className="ss-container">
                  <div className="section-inner">
                    <h2 id={headingId}>{section.title}</h2>
                    <p className="section-lede">{inlineMd(section.body)}</p>
                    {items ? (
                      <ul className="points-list">
                        {items.map((item) => (
                          <li key={item.title}>
                            <strong>{item.title}</strong> {inlineMd(item.body)}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              </section>
            );
          }

          if (section.id === "start") {
            return (
              <section className="page-section home-start" id="start" key={section.id} aria-labelledby={headingId}>
                <div className="ss-container">
                  <div className="home-start-inner">
                    <div>
                      <h2 id={headingId}>{section.title}</h2>
                      <p>{inlineMd(section.body)}</p>
                    </div>
                    {content.ctas?.map((cta) => (
                      <a key={cta.href} className={cta.primary ? "ss-primary home-start-cta" : "text-link home-start-cta"} href={cta.href}>
                        {cta.label}
                      </a>
                    ))}
                  </div>
                </div>
              </section>
            );
          }

          // Any future section renders as quiet prose, after the drawn ones.
          return (
            <section className="page-section" id={section.id} key={section.id} aria-labelledby={headingId}>
              <div className="ss-container">
                <div className="section-inner">
                  <h2 id={headingId}>{section.title}</h2>
                  <p className="section-lede">{inlineMd(section.body)}</p>
                </div>
              </div>
            </section>
          );
        })}

        <section className="page-section" id="faq" aria-labelledby="faq-title">
          <div className="ss-container">
            <div className="section-inner">
              <h2 id="faq-title">{t.faqTitle}</h2>
              <div className="faq-list">
                {faq.map((item) => (
                  <details key={item.question}>
                    <summary>{item.question}</summary>
                    <p>{inlineMd(item.answer)}</p>
                  </details>
                ))}
              </div>
              <p className="home-end">
                <a className="text-link" href="#vocal-remover">
                  {t.endAction}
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
