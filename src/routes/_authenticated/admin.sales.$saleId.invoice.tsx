import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { TRANSPORT_NAME, addonLabel, isTransport, n, peso, saleCode, statusLabel } from "@/lib/finance";
import { downloadInvoicePdf, invoiceDataFromSale } from "@/lib/invoice-pdf";
import { brandName, copyText, gmailComposeUrl, invoiceMessage, useBusinessInfo } from "@/lib/messages";
import { siteSettingsQuery } from "@/lib/site.functions";

export const Route = createFileRoute("/_authenticated/admin/sales/$saleId/invoice")({
  head: () => ({ meta: [{ title: "Invoice | Recibo Memorato Admin" }, { name: "robots", content: "noindex" }] }),
  component: Invoice,
});

function Invoice() {
  const { saleId } = Route.useParams();
  const biz = useBusinessInfo();
  const site = useQuery(siteSettingsQuery);
  const [note, setNote] = useState<string | null>(null);
  const qc = useQueryClient();
  const [transportOn, setTransportOn] = useState(false);
  const [transportAmount, setTransportAmount] = useState("");
  const [savingTransport, setSavingTransport] = useState(false);
  const q = useQuery({
    queryKey: ["biz", "sale", saleId, "invoice"],
    queryFn: async () => {
      const run = (fields: string) => (supabase as any).from("sales").select(fields).eq("id", saleId).maybeSingle();
      let result = await run("*, sale_addons(*)");
      if (result.error) result = await run("*");
      if (result.error) throw result.error;
      return result.data as (Database["public"]["Tables"]["sales"]["Row"] & {
        sale_addons?: { id: string; name_snapshot: string; unit_price_snapshot: number; quantity: number; total_price: number }[];
        event_theme?: string | null;
        event_venue?: string | null;
      }) | null;
    },
  });
  // Fill the transportation box from what's saved on the sale.
  const savedTransport = q.data?.sale_addons?.find((a) => isTransport(a.name_snapshot));
  useEffect(() => {
    setTransportOn(Boolean(savedTransport));
    setTransportAmount(savedTransport ? String(n(savedTransport.unit_price_snapshot)) : "");
  }, [savedTransport?.id, savedTransport?.unit_price_snapshot]);

  async function saveTransport() {
    const amount = transportOn ? n(transportAmount) : 0;
    setSavingTransport(true);
    let error: { message: string } | null = null;
    if (amount > 0 && savedTransport) {
      ({ error } = await (supabase as any).from("sale_addons").update({ unit_price_snapshot: amount }).eq("id", savedTransport.id));
    } else if (amount > 0) {
      ({ error } = await (supabase as any).from("sale_addons").insert({
        sale_id: saleId, addon_id: null, name_snapshot: TRANSPORT_NAME,
        unit_price_snapshot: amount, quantity: 1, unit_cost_snapshot: 0,
      }));
    } else if (savedTransport) {
      ({ error } = await (supabase as any).from("sale_addons").delete().eq("id", savedTransport.id));
    }
    setSavingTransport(false);
    if (error) {
      setNote(`Could not save the transportation fee: ${error.message}`);
      return;
    }
    setNote(amount > 0 ? `Transportation fee of ${peso(amount)} added to the total.` : "Transportation fee removed.");
    await qc.invalidateQueries({ queryKey: ["biz"] });
  }

  if (q.isPending) return <div className="adm-page"><p>Loading…</p></div>;
  if (!q.data) return <div className="adm-page"><p>Sale not found.</p></div>;
  const s = q.data;
  const addonLines = s.sale_addons ?? [];
  const unit = s.quantity ? n(s.selling_price) / s.quantity : n(s.selling_price);
  const payment = biz.data?.paymentInstructions ?? "";
  const reservationFee = n(biz.data?.agreementDefaults?.["reservationFee"] ?? 1000);
  const message = invoiceMessage(s as never, brandName(site.data), payment, reservationFee);
  const brandUpper = [site.data?.brandLine1 ?? "RECIBO", site.data?.brandLine2 ?? "MEMORATO"].join(" ");
  const tagline = (site.data?.brandSub ?? "by the bitsize sibs").toLowerCase();
  const pdfData = invoiceDataFromSale(s as never, {
    brand: brandUpper,
    tagline,
    paymentInstructions: payment,
    reservationFee,
  });
  const mailUrl = gmailComposeUrl({
    from: biz.data?.email, to: s.customer_email ?? "", subject: message.subject, body: message.body,
  });

  return (
    <div className="adm-page">
      <div className="adm-head inv-noprint">
        <Link to="/admin/sales/$saleId" params={{ saleId }}>← Back to sale</Link>
        <div className="adm-row">
          <Button asChild variant="outline"><a href={mailUrl} target="_blank" rel="noreferrer">Email invoice</a></Button>
          <Button
            variant="outline"
            onClick={async () => setNote((await copyText(message.body)) ? "Invoice text copied. Paste it into Messenger or any chat." : "Could not copy automatically.")}
          >
            Copy invoice text
          </Button>
          <Button onClick={() => downloadInvoicePdf(pdfData)}>Download PDF</Button>
          <Button variant="outline" onClick={() => window.print()}>Print</Button>
        </div>
      </div>
      {note ? <p className="adm-hint inv-noprint">{note}</p> : null}
      <div className="adm-card inv-noprint" style={{ marginBottom: 16, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
        <label className="adm-check" style={{ margin: 0 }}>
          <input type="checkbox" checked={transportOn} onChange={(e) => setTransportOn(e.target.checked)} />
          Add transportation fee (event outside Victoria)
        </label>
        {transportOn ? (
          <label style={{ display: "flex", gap: 8, alignItems: "center", margin: 0 }}>
            Amount ₱
            <input
              type="number" min="0" step="50" inputMode="decimal" value={transportAmount}
              placeholder="e.g. 500" style={{ width: 120 }}
              onChange={(e) => setTransportAmount(e.target.value)}
            />
          </label>
        ) : null}
        <Button
          variant="outline"
          onClick={saveTransport}
          disabled={savingTransport || (transportOn ? n(transportAmount) <= 0 && !savedTransport : !savedTransport) || (transportOn && savedTransport !== undefined && n(transportAmount) === n(savedTransport.unit_price_snapshot))}
        >
          {savingTransport ? "Saving…" : transportOn ? (savedTransport ? "Update fee" : "Add to invoice") : "Remove fee"}
        </Button>
      </div>
      <article className="inv-sheet">
        <header className="inv-top">
          <div><strong className="inv-brand">{brandUpper}</strong><div className="inv-muted">{tagline}</div></div>
          <div className="inv-right"><h1>INVOICE</h1><div>No. {saleCode(s.sale_number)}</div><div>Date: {new Date().toISOString().slice(0, 10)}</div></div>
        </header>
        <section className="inv-cols">
          <div><div className="inv-muted">Billed to</div><strong>{s.customer_name}</strong>
            {s.customer_contact && <div>{s.customer_contact}</div>}{s.customer_email && <div>{s.customer_email}</div>}</div>
          <div><div className="inv-muted">{pdfData.details.heading === "EVENT" ? "Event" : pdfData.details.heading === "POP-UP" ? "Pop-up" : "Date of sale"}</div>
            <strong>{pdfData.details.title}</strong>
            {pdfData.details.lines.map((line) => <div key={line}>{line}</div>)}</div>
        </section>
        <table className="inv-table">
          <thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
          <tbody>
            <tr><td>{s.package_name_snapshot ?? "Photobooth service"}</td><td>{s.quantity}</td><td>{peso(unit)}</td><td>{peso(s.selling_price)}</td></tr>
            {addonLines.map((a) => (
              <tr key={a.id}><td>{addonLabel(a.name_snapshot)}</td><td>{n(a.quantity)}</td><td>{peso(a.unit_price_snapshot)}</td><td>{peso(a.total_price)}</td></tr>
            ))}
          </tbody>
        </table>
        <dl className="inv-totals">
          <dt>Subtotal</dt><dd>{peso(pdfData.subtotal)}</dd>
          {pdfData.discount > 0 && <><dt>Discount</dt><dd>− {peso(pdfData.discount)}</dd></>}
          <dt><strong>Total</strong></dt><dd><strong>{peso(pdfData.total)}</strong></dd>
          <dt>{pdfData.paidLabel}</dt><dd>{peso(pdfData.paid)}</dd>
          <dt><strong>{pdfData.balance > 0 && pdfData.paid > 0 ? "Remaining balance" : "Balance due"}</strong></dt>
          <dd><strong>{peso(pdfData.balance)}</strong></dd>
          {pdfData.downpaymentRequired ? (
            <><dt className="inv-muted">Downpayment to confirm booking</dt><dd className="inv-muted">{peso(pdfData.downpaymentRequired)}</dd></>
          ) : null}
        </dl>
        <p className="inv-muted">Status: {statusLabel(s.payment_status)}</p>
        {payment && pdfData.balance > 0 ? (
          <div>
            <div className="inv-muted">How to pay</div>
            <p style={{ whiteSpace: "pre-line", margin: "4px 0 0" }}>{payment}</p>
          </div>
        ) : null}
        <p className="inv-foot">Thank you! Because memories need proofs.</p>
      </article>
    </div>
  );
}
