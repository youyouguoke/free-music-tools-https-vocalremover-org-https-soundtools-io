"use client";

import { useEffect, useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";

export type PlanItem = { title: string; body: string };

// Checkout anchors. Each paid tier gets its own link; the monthly/annual
// toggle only switches which set is visible — both sets stay in the HTML.
function checkoutHref(tier: string, period: "month" | "year") {
  return period === "month"
    ? `/api/pay/checkout?plan=${tier}`
    : `/api/pay/checkout?plan=${tier}&period=year`;
}

function checkoutAttrs(tier: string, period: "month" | "year") {
  return {
    "data-shipsite-checkout": "",
    "data-product": tier,
    "data-shipsite-cta": "",
    "data-shipsite-moment": "page",
    "data-shipsite-offer": tier,
  } as const;
}

export default function PricingPlans({
  id,
  free,
  proMonthly,
  proYearly,
  studioMonthly,
  studioYearly,
  t,
}: {
  id?: string;
  free: PlanItem;
  proMonthly: PlanItem;
  proYearly: PlanItem;
  studioMonthly: PlanItem;
  studioYearly: PlanItem;
  t: UiStrings;
}) {
  const [billing, setBilling] = useState<"month" | "year">("month");
  const [payReady, setPayReady] = useState(false);
  useEffect(() => {
    fetch("/api/pay/status").then((r) => r.json()).then((p) => setPayReady(p?.ready === true)).catch(() => {});
  }, []);

  return (
    <section id={id} className="plan-area">
      <div className="billing-toggle" role="group" aria-label="Billing period">
        <button
          type="button"
          className="billing-btn"
          aria-pressed={billing === "month"}
          onClick={() => setBilling("month")}
        >
          {t.monthly}
        </button>
        <button
          type="button"
          className="billing-btn"
          aria-pressed={billing === "year"}
          onClick={() => setBilling("year")}
        >
          {t.yearly}
        </button>
      </div>

      <div className="plan-grid">
        <article className="plan-card plan-free">
          <h3>{free.title}</h3>
          <p>{free.body}</p>
          <p className="plan-price-big">$0</p>
          <a className="btn btn-ghost" href="/#remover">{t.openAudioFile}</a>
        </article>

        <article className="plan-card plan-featured">
          <h3>Pro</h3>
          <p className="plan-price-big">
            <span hidden={billing !== "month"}>$7.50</span>
            <span hidden={billing !== "year"}>$6.25</span>
            <span className="plan-per"> / {t.perMonth ?? "month"}</span>
          </p>
          <p className="plan-terms" hidden={billing !== "year"}>{t.billedYearly} $75</p>
          <p>{billing === "month" ? proMonthly.body : proYearly.body}</p>
          {payReady ? (
            <a
              className="btn btn-primary"
              href={checkoutHref("pro", billing)}
              {...checkoutAttrs("pro", billing)}
              data-billing={billing}
            >
              {t.choosePro ?? "Get Pro"}
            </a>
          ) : (
            <button type="button" className="btn btn-primary" disabled>
              {t.payPending ?? "Checkout coming soon"}
            </button>
          )}
        </article>

        <article className="plan-card">
          <h3>Studio</h3>
          <p className="plan-price-big">
            <span hidden={billing !== "month"}>$15</span>
            <span hidden={billing !== "year"}>$12.50</span>
            <span className="plan-per"> / {t.perMonth ?? "month"}</span>
          </p>
          <p className="plan-terms" hidden={billing !== "year"}>{t.billedYearly} $150</p>
          <p>{billing === "month" ? studioMonthly.body : studioYearly.body}</p>
          {payReady ? (
            <a
              className="btn btn-secondary"
              href={checkoutHref("studio", billing)}
              {...checkoutAttrs("studio", billing)}
              data-billing={billing}
            >
              {t.chooseStudio ?? "Get Studio"}
            </a>
          ) : (
            <button type="button" className="btn btn-secondary" disabled>
              {t.payPending ?? "Checkout coming soon"}
            </button>
          )}
        </article>
      </div>
    </section>
  );
}
