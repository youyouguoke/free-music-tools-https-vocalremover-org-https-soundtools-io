import { inlineMd } from "@/lib/inline-md";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import VocalRemoverTool from "./VocalRemoverTool";
import type { NativeRouteProps } from "./registry";

/* Sections whose item lists read as cards, and the glyph each card opens with. */
const CARD_SECTIONS: Record<string, "stop" | "go"> = { cannot: "stop", "open-a-tool": "go" };

function FlowGlyph({ kind }: { kind: "stop" | "go" }) {
  return kind === "stop" ? (
    <svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <circle cx="14" cy="14" r="13" fill="var(--bad-soft)" />
      <path d="M9.5 9.5l9 9m0-9l-9 9" stroke="var(--bad)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </svg>
  ) : (
    <svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <circle cx="14" cy="14" r="13" fill="var(--accent-soft)" />
      <path d="M8 14h10m-4.5-5.5L19 14l-5.5 5.5" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

function PrivacyFlowFigure() {
  return (
    <figure className="flow-figure">
      <svg viewBox="0 0 640 118" role="img" aria-label="Diagram: your file opens in your browser, the browser produces the result, you download it — no server sits between them">
        <rect x="8" y="26" width="176" height="60" rx="10" fill="var(--surface-alt)" />
        <text x="96" y="52" textAnchor="middle" fill="var(--text)" fontSize="16" fontWeight="700">Your file</text>
        <text x="96" y="72" textAnchor="middle" fill="var(--text-muted)" fontSize="13">on your device</text>
        <path d="M192 56h40m-9-8l9 8-9 8" stroke="var(--line)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <rect x="240" y="26" width="176" height="60" rx="10" fill="var(--accent-soft)" />
        <text x="328" y="52" textAnchor="middle" fill="var(--text)" fontSize="16" fontWeight="700">Your browser</text>
        <text x="328" y="72" textAnchor="middle" fill="var(--text-muted)" fontSize="13">does the work</text>
        <path d="M424 56h40m-9-8l9 8-9 8" stroke="var(--line)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <rect x="472" y="26" width="160" height="60" rx="10" fill="var(--secondary-soft)" />
        <text x="552" y="52" textAnchor="middle" fill="var(--text)" fontSize="16" fontWeight="700">Your download</text>
        <text x="552" y="72" textAnchor="middle" fill="var(--text-muted)" fontSize="13">back to your device</text>
        <text x="320" y="110" textAnchor="middle" fill="var(--text-muted)" fontSize="13.5">nothing is uploaded — no server touches the file</text>
      </svg>
      <figcaption>The whole run happens in the tab: file in, result out, device to device.</figcaption>
    </figure>
  );
}

function HowItWorksFlowFigure() {
  return (
    <figure className="flow-figure">
      <svg viewBox="0 0 640 96" role="img" aria-label="Diagram: open a file, your browser processes it, you listen to the preview, you download the result">
        {[
          { x: 8, w: 140, label: "Open a file" },
          { x: 172, w: 172, label: "Your browser works" },
          { x: 368, w: 140, label: "Listen" },
          { x: 532, w: 100, label: "Download" },
        ].map((stop, i, stops) => (
          <g key={stop.label}>
            <rect x={stop.x} y="16" width={stop.w} height="52" rx="10" fill={i === 1 ? "var(--accent-soft)" : "var(--surface-alt)"} />
            <text x={stop.x + stop.w / 2} y="47" textAnchor="middle" fill="var(--text)" fontSize="14.5" fontWeight="700">{stop.label}</text>
            {i < stops.length - 1 ? (
              <path
                d={`M${stop.x + stop.w + 2} 42h${stops[i + 1].x - stop.x - stop.w - 14}m-8-7l8 7-8 7`}
                stroke="var(--line)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none"
              />
            ) : null}
          </g>
        ))}
        <text x="320" y="90" textAnchor="middle" fill="var(--text-muted)" fontSize="13.5">every step runs on this page — the file never leaves your device</text>
      </svg>
    </figure>
  );
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <section className="tool-stage" id="remover" aria-labelledby="page-title">
          <h1 id="page-title" className="stage-title">{content.h1}</h1>
          <VocalRemoverTool
            t={t}
            example={{
              original: "/examples/original.wav",
              instrumental: "/examples/instrumental.wav",
              vocals: "/examples/vocals.wav",
              title: "Maple Leaf Rag",
              artist: "United States Air Force Band, Strolling Strings",
              license: "public domain",
              source: "https://commons.wikimedia.org/wiki/File:Maple_Leaf_Rag_-_United_States_Air_Force_Band.ogg",
            }}
          />
          <p className="stage-intro">{inlineMd(content.heroText)}</p>
        </section>

        {content.sections.map((section) => (
          <section className="page-section" id={section.id} key={section.id}>
            <div className="section-inner">
              <h2>{section.title}</h2>
              {"steps" in section && section.steps ? (
                <>
                  <p className="section-lede">{inlineMd(section.body)}</p>
                  <HowItWorksFlowFigure />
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
                  {section.id === "privacy" ? <PrivacyFlowFigure /> : null}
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
                  {section.items ? (
                    <ul className={section.id in CARD_SECTIONS ? "flow-grid" : "points-list"}>
                      {section.items.map((item) => (
                        <li key={item.title}>
                          {section.id in CARD_SECTIONS ? <FlowGlyph kind={CARD_SECTIONS[section.id]} /> : null}
                          <h3>{item.title}</h3>
                          <p>{inlineMd(item.body)}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {section.table ? (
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
                  <div className="cta-row">
                    {content.ctas.map((cta) =>
                      cta.primary ? (
                        <a className="btn btn-primary" key={cta.href} href={cta.href}>{cta.label}</a>
                      ) : (
                        <a className="btn btn-ghost" key={cta.href} href={cta.href}>{cta.label}</a>
                      ),
                    )}
                  </div>
                </>
              )}
            </div>
          </section>
        ))}

        <section className="page-section" id="faq">
          <div className="section-inner">
            <h2>Frequently asked questions</h2>
            <div className="faq-list">
              {(content.faq ?? []).map((item) => (
                <details key={item.question}>
                  <summary>{item.question}</summary>
                  <p>{inlineMd(item.answer)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="page-section closing-band" id="start">
          <div className="section-inner">
            <p className="section-lede">Open a song and hear the vocals and the backing on their own.</p>
            <div className="cta-row">
              <a className="btn btn-primary" href="#remover">{t.separateNotReady}</a>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
