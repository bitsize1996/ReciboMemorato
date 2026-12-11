import { Link, createFileRoute } from "@tanstack/react-router";

import { Stat, useRange } from "@/components/admin/RangeFilter";
import { useAddons, useMaterials, usePackages, useSales } from "@/lib/admin-data";
import { inRange, margin, n, pct, peso, saleCode, statusLabel, stockValue, sumSales } from "@/lib/finance";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({ meta: [{ title: "Overview | Recibo Memorato Admin" }, { name: "robots", content: "noindex" }] }),
  component: Overview,
});

const SERVICE_TYPES: { type: string; label: string }[] = [
  { type: "event", label: "Event photobooth" },
  { type: "made_to_order", label: "Made to order" },
  { type: "popup_print", label: "Pop-up pay-per-print" },
];

/** A simple home page: your services, your sales and your inventory. */
function Overview() {
  const sales = useSales();
  const packages = usePackages();
  const addons = useAddons();
  const materials = useMaterials();
  const { range, ui } = useRange("month");

  // Sales
  const allSales = (sales.data ?? []).filter((s) => s.payment_status !== "cancelled");
  const rows = allSales.filter((s) => (!range.from && !range.to ? true : inRange(s.booking_date, range)));
  const t = sumSales(rows);
  const unpaid = allSales.filter((s) => s.totals.netRevenue - n(s.amount_paid) > 0);
  const unpaidTotal = unpaid.reduce((a, s) => a + (s.totals.netRevenue - n(s.amount_paid)), 0);

  // Services
  const activePackages = (packages.data ?? []).filter((p) => p.active);
  const activeAddons = (addons.data?.rows ?? []).filter((a) => a.active);

  // Inventory
  const activeMaterials = (materials.data ?? []).filter((m) => m.active);
  const stockTotal = activeMaterials.reduce((a, m) => a + stockValue(m.current_stock, m.current_unit_cost), 0);
  const needsRestock = activeMaterials
    .filter((m) => n(m.current_stock) <= 0 || (m.min_stock !== null && n(m.current_stock) <= n(m.min_stock)))
    .sort((a, b) => n(a.current_stock) - n(b.current_stock));

  return (
    <div className="adm-page">
      <header className="adm-head">
        <h1>Overview</h1>
      </header>

      {/* SALES */}
      <section className="adm-card" style={{ marginBottom: 16 }}>
        <div className="adm-head" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Sales</h2>
          {ui}
        </div>
        {sales.isPending ? <p>Loading…</p> : sales.error ? <p className="adm-error">Could not load sales.</p> : (
          <>
            <div className="adm-stats">
              <Stat label="Sales" value={peso(t.revenue)} sub={`${rows.length} ${rows.length === 1 ? "sale" : "sales"}`} />
              <Stat label="Profit" value={peso(t.profit)} sub={`Margin ${pct(margin(t.profit, t.revenue))}`} />
              <Stat label="Still to collect" value={peso(unpaidTotal)} sub={`${unpaid.length} with a balance`} />
            </div>
            {rows.length === 0 ? <p className="adm-empty">No sales in this period.</p> : (
              <table className="adm-table" style={{ marginTop: 12 }}>
                <thead><tr><th>Sale</th><th>Customer</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.slice(0, 5).map((s) => (
                    <tr key={s.id}>
                      <td><Link to="/admin/sales/$saleId" params={{ saleId: s.id }}>{saleCode(s.sale_number)}</Link></td>
                      <td>{s.customer_name}</td>
                      <td>{s.booking_date}</td>
                      <td>{peso(s.totals.netRevenue)}</td>
                      <td>{statusLabel(s.payment_status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="adm-row" style={{ gap: 16, marginTop: 10 }}>
              <Link to="/admin/sales/events">Event bookings →</Link>
              <Link to="/admin/sales/orders">Made-to-order →</Link>
              <Link to="/admin/popup">Pop-up →</Link>
              <Link to="/admin/sales">All sales →</Link>
            </p>
          </>
        )}
      </section>

      {/* SERVICES */}
      <section className="adm-card" style={{ marginBottom: 16 }}>
        <h2>Services</h2>
        {packages.isPending ? <p>Loading…</p> : (
          <>
            <div className="adm-stats">
              {SERVICE_TYPES.map((s) => {
                const list = activePackages.filter((p) => (p.service_type ?? "event") === s.type);
                const prices = list.map((p) => n(p.selling_price)).filter((x) => x > 0);
                return (
                  <Stat
                    key={s.type}
                    label={s.label}
                    value={`${list.length} ${list.length === 1 ? "package" : "packages"}`}
                    sub={prices.length ? `${peso(Math.min(...prices))} – ${peso(Math.max(...prices))}` : "none yet"}
                  />
                );
              })}
              <Stat label="Add-ons" value={String(activeAddons.length)} sub="extra hours, keychains, guest books…" />
            </div>
            <p style={{ marginTop: 10 }}><Link to="/admin/packages">Manage packages and add-ons →</Link></p>
          </>
        )}
      </section>

      {/* INVENTORY */}
      <section className="adm-card">
        <h2>Inventory</h2>
        {materials.isPending ? <p>Loading…</p> : (
          <>
            <div className="adm-stats">
              <Stat label="Materials" value={String(activeMaterials.length)} />
              <Stat label="Stock value" value={peso(stockTotal)} />
              <Stat label="Need restocking" value={String(needsRestock.length)} sub={needsRestock.length ? "low or out of stock" : "all good"} />
            </div>
            {needsRestock.length > 0 ? (
              <table className="adm-table" style={{ marginTop: 12 }}>
                <thead><tr><th>Material</th><th>In stock</th><th>Minimum</th></tr></thead>
                <tbody>
                  {needsRestock.slice(0, 8).map((m) => (
                    <tr key={m.id}>
                      <td>{m.name}</td>
                      <td className={n(m.current_stock) <= 0 ? "adm-neg" : ""}>{n(m.current_stock)} {m.unit}</td>
                      <td>{m.min_stock === null ? "—" : `${n(m.min_stock)} ${m.unit}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            <p style={{ marginTop: 10 }}><Link to="/admin/materials">Open inventory →</Link></p>
          </>
        )}
      </section>
    </div>
  );
}
