import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute, useRouterState } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { claimAdmin, getAdminStatus } from "@/lib/events.functions";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin | Recibo Memorato" },
      { name: "description", content: "Private Recibo Memorato business dashboard." },
      { property: "og:title", content: "Admin | Recibo Memorato" },
      { property: "og:description", content: "Private business dashboard." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminLayout,
});

// The main menu: just your services, sales and inventory.
const NAV_SECTIONS = [
  { label: null, items: [{ to: "/admin", label: "Overview", exact: true }] },
  {
    label: "Services",
    items: [{ to: "/admin/packages", label: "Packages & add-ons" }],
  },
  {
    label: "Sales",
    items: [
      { to: "/admin/sales/events", label: "Event bookings" },
      { to: "/admin/sales/orders", label: "Made-to-order sales" },
      { to: "/admin/popup", label: "Pop-up sales" },
      { to: "/admin/sales", label: "All sales", exact: true },
    ],
  },
  {
    label: "Inventory",
    items: [{ to: "/admin/materials", label: "Materials" }],
  },
] as const;

// Everything else, tucked under "More" so the menu stays short.
const MORE_ITEMS = [
  { to: "/admin/inquiries", label: "Inquiries" },
  { to: "/admin/calendar", label: "Calendar" },
  { to: "/admin/expenses", label: "Expenses" },
  { to: "/admin/reports", label: "Reports" },
  { to: "/admin/showcase", label: "Proof of orders" },
  { to: "/admin/events", label: "Gallery" },
  { to: "/admin/backdrops", label: "Backdrops" },
  { to: "/admin/testimonials", label: "Reviews" },
  { to: "/admin/customize", label: "Customize website" },
  { to: "/admin/settings", label: "Settings" },
] as const;

function AdminLayout() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const onMorePage = MORE_ITEMS.some((item) => pathname.startsWith(item.to));
  // Starts open when you land directly on one of the "More" pages.
  const [showMore, setMoreOpen] = useState(onMorePage);
  const status = useQuery({ queryKey: ["admin-status"], queryFn: () => getAdminStatus() });
  // Number of unanswered inquiries, shown as a badge. Quietly 0 if the table isn't set up yet.
  const newInquiries = useQuery({
    queryKey: ["biz", "inquiries-new"],
    enabled: status.data?.isAdmin === true,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await (supabase as any)
        .from("inquiries")
        .select("id", { count: "exact", head: true })
        .eq("status", "new");
      return error ? 0 : (count ?? 0);
    },
  });
  const claim = useMutation({
    mutationFn: () => claimAdmin(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-status"] }),
  });

  if (status.isPending) return <div className="admin-shell admin-center">Loading…</div>;
  if (!status.data?.isAdmin) {
    return (
      <div className="admin-shell admin-center">
        <div className="adm-card" style={{ maxWidth: 420 }}>
          <h1>Owner access</h1>
          {status.data?.canClaim ? (
            <>
              <p>No owner has been set yet. Claim it with this account.</p>
              <Button onClick={() => claim.mutate()} disabled={claim.isPending}>
                Make this account the owner
              </Button>
            </>
          ) : (
            <p>This account doesn't have admin access.</p>
          )}
          <p><Link to="/">Back to website</Link></p>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      <aside className={`adm-side ${open ? "is-open" : ""}`}>
        <div className="adm-brand">RECIBO MEMORATO <span>ADMIN</span></div>
        <nav>
          {NAV_SECTIONS.map((section, index) => (
            <div key={section.label ?? `top-${index}`} style={{ display: "grid", gap: 2 }}>
              {section.label ? (
                <p
                  style={{
                    margin: "14px 0 4px",
                    padding: "0 .75rem",
                    fontSize: 11,
                    letterSpacing: ".08em",
                    textTransform: "uppercase",
                    opacity: 0.55,
                  }}
                >
                  {section.label}
                </p>
              ) : null}
              {section.items.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  activeOptions={{ exact: "exact" in item }}
                  activeProps={{ className: "is-active" }}
                  onClick={() => setOpen(false)}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          ))}
          <div style={{ display: "grid", gap: 2 }}>
            <button
              type="button"
              onClick={() => setMoreOpen(!showMore)}
              aria-expanded={showMore}
              style={{
                margin: "14px 0 4px",
                padding: "0 .75rem",
                fontSize: 11,
                letterSpacing: ".08em",
                textTransform: "uppercase",
                opacity: 0.55,
                background: "none",
                border: 0,
                color: "inherit",
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              More {showMore ? "▴" : "▾"}
              {!showMore && (newInquiries.data ?? 0) > 0 ? (
                <span style={{ marginLeft: 8, padding: "1px 7px", borderRadius: 999, background: "#d40e14", color: "#fff", fontSize: 10, fontWeight: 700, letterSpacing: 0 }}>
                  {newInquiries.data}
                </span>
              ) : null}
            </button>
            {showMore
              ? MORE_ITEMS.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    activeProps={{ className: "is-active" }}
                    onClick={() => setOpen(false)}
                  >
                    {item.label}
                    {item.to === "/admin/inquiries" && (newInquiries.data ?? 0) > 0 ? (
                      <span style={{ marginLeft: 8, padding: "1px 8px", borderRadius: 999, background: "#d40e14", color: "#fff", fontSize: 11, fontWeight: 700 }}>
                        {newInquiries.data}
                      </span>
                    ) : null}
                  </Link>
                ))
              : null}
          </div>
        </nav>
        <Link to="/" className="adm-back">View website</Link>
      </aside>
      <div className="adm-main">
        <button type="button" className="adm-menu" onClick={() => setOpen(!open)}>☰ Menu</button>
        <Outlet />
      </div>
    </div>
  );
}
