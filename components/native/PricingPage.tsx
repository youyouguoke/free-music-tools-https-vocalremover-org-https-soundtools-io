import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { inlineMd } from "@/lib/inline-md";
import type { NativeRouteProps } from "./registry";
import PricingPlans from "./PricingPlans";
import type { PlanItem } from "./PricingPlans";

// The pricing page: the plans lead (monthly/annual toggle with both sets in
// the HTML), then the comparison table, then how payment works.
export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const plans = content.sections.find((s) => s.id === "plans");
  const items = plans && "items" in plans ? (plans.items as PlanItem[]) : [];
  const [free, proMonthly, proYearly, studioMonthly, studioYearly] = items;

  return (
    <>
      <SiteHeader config={config} />
      <main id="main" className="page-main">
        <div className="reading-column">
          <h1>{content.h1}</h1>
          <p className="page-lede">{inlineMd(content.heroText)}</p>
          {free && proMonthly && proYearly && studioMonthly && studioYearly ? (
            <PricingPlans
              id={plans?.id}
              free={free}
              proMonthly={proMonthly}
              proYearly={proYearly}
              studioMonthly={studioMonthly}
              studioYearly={studioYearly}
              t={t}
            />
          ) : null}
          {content.sections
            .filter((s) => s.id !== "plans")
            .map((section) => (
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
              </section>
            ))}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
