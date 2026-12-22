import { inlineMd } from "@/lib/inline-md";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import VocalRemoverTool from "./VocalRemoverTool";
import type { NativeRouteProps } from "./registry";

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
                    <ul className="points-list">
                      {section.items.map((item) => (
                        <li key={item.title}>
                          <strong>{item.title}</strong> — {inlineMd(item.body)}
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
