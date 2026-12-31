import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { adminApi, fmtBase, fmtDate } from "@/lib/api";
import { MediaImg } from "@/components/store/MediaImg";
import { Card, PageHeader, Pill } from "@/components/admin/ui";

const Stat = ({ label, value, testid }) => (
  <div className="card-flat p-5" data-testid={testid}><p className="text-xs uppercase tracking-wider text-charcoal/60">{label}</p><p className="mt-2 font-display text-3xl font-semibold">{value}</p></div>
);

export default function Dashboard() {
  const { data: d, isError } = useQuery({ queryKey: ["admin", "dashboard"], queryFn: () => adminApi.get("/dashboard").then((r) => r.data) });
  if (isError) return <p className="text-red-700">Could not load dashboard.</p>;
  if (!d) return <div className="h-40 animate-pulse rounded-md bg-cream" />;
  return (
    <div>
      <PageHeader title="Dashboard" sub="Live figures from the database." />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Total products" value={d.products.total} testid="stat-total-products" />
        <Stat label="Published" value={d.products.published} testid="stat-published" />
        <Stat label="Drafts" value={d.products.draft} testid="stat-drafts" />
        <Stat label="Out of stock" value={d.products.out_of_stock} testid="stat-out-of-stock" />
        <Stat label="On sale" value={d.products.on_sale} testid="stat-on-sale" />
        <Stat label="Enquiries" value={d.enquiries.total} testid="stat-enquiries" />
        <Stat label="New enquiries" value={d.enquiries.new} testid="stat-new-enquiries" />
        <Stat label="Customers" value={d.customers} testid="stat-customers" />
      </div>
      <Card title="Confirmed revenue" className="mt-6">
        <p className="mb-2 text-xs text-charcoal/50">Only enquiries you marked Confirmed with an amount. WhatsApp clicks never count.</p>
        {d.confirmed_revenue.length ? d.confirmed_revenue.map((r) => <p key={r.currency} className="font-display text-xl" data-testid="confirmed-revenue">{fmtBase(r.amount_minor, r.currency)} <span className="text-sm text-charcoal/50">from {r.orders} confirmed</span></p>)
          : <p className="text-sm text-charcoal/60" data-testid="confirmed-revenue-empty">No confirmed sales recorded yet.</p>}
      </Card>
      {d.analytics && <Card title="Customer activity" className="mt-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Product views" value={d.analytics["product.view"] || 0} />
          <Stat label="Shop searches" value={d.analytics["store.search"] || 0} />
          <Stat label="Print requests" value={d.analytics["custom_print.request_submitted"] || 0} />
          <Stat label="Abandoned briefs" value={d.analytics["custom_print.request_abandoned"] || 0} />
        </div>
      </Card>}
      {d.operations && <Card title="Daily work queue" className="mt-6" action={<Link to="/admin/custom-requests" className="text-xs underline">Open all requests</Link>}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="admin-operations-summary">
          <Link to="/admin/custom-requests?priority=urgent" aria-label="Show urgent custom-print requests"><Stat label="Urgent" value={d.operations.urgent_requests} testid="stat-urgent-requests" /></Link>
          <Link to="/admin/custom-requests?unassigned=1" aria-label="Show unassigned custom-print requests"><Stat label="Unassigned" value={d.operations.unassigned_requests} testid="stat-unassigned-requests" /></Link>
          <Link to="/admin/custom-requests?overdue=1" aria-label="Show overdue custom-print requests"><Stat label="Overdue" value={d.operations.overdue_requests} testid="stat-overdue-requests" /></Link>
          <Stat label="Enquiry conversion" value={`${d.operations.conversion_rate}%`} testid="stat-conversion-rate" />
          <Stat label="Brief abandonment" value={`${d.operations.abandonment_rate}%`} testid="stat-abandonment-rate" />
        </div>
      </Card>}
      {d.work_queue && <Card title="Requests to review today" className="mt-6">
        {d.work_queue.length ? <ul className="divide-y divide-line" data-testid="admin-daily-work-queue">
          {d.work_queue.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <Link to="/admin/custom-requests" className="min-w-0 underline">
                <span className="font-medium">{item.object_name}</span>
                <span className="block text-xs text-charcoal/50">{item.reference} · {item.customer_name || "Customer"} · {fmtDate(item.created_at)}</span>
              </Link>
              <div className="flex items-center gap-2">
                <Pill s={item.priority || "normal"} />
                <Pill s={item.status} />
              </div>
            </li>
          ))}
        </ul> : <p className="text-sm text-charcoal/60">No active custom-print work is waiting.</p>}
      </Card>}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Recent products" action={<Link to="/admin/products" className="text-xs underline">View all</Link>}>
          <ul className="space-y-3">{d.recent_products.map((p) => (
            <li key={p.id}><Link to={`/admin/products/${p.id}`} className="flex items-center gap-3"><MediaImg id={p.images?.[0]?.media_id} className="h-10 w-10 rounded" alt="" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.name}</p><p className="text-xs text-charcoal/50">{fmtBase(p.base_price_minor, p.base_currency)}</p></div><Pill s={p.status} /></Link></li>
          ))}</ul>
        </Card>
        <Card title="Latest enquiries" action={<Link to="/admin/enquiries" className="text-xs underline">View all</Link>}>
          {d.recent_enquiries.length ? <ul className="space-y-3">{d.recent_enquiries.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 text-sm"><div className="min-w-0"><p className="truncate font-medium">{e.customer_name || "Customer"}</p><p className="truncate text-xs text-charcoal/50">{e.product_name} · {fmtDate(e.created_at)}</p></div><Pill s={e.status} /></li>
          ))}</ul> : <p className="text-sm text-charcoal/60">No enquiries yet.</p>}
        </Card>
        <Card title="Recent activity">
          <ul className="space-y-2 text-xs">{d.recent_activity.map((a) => <li key={a.id} className="flex justify-between gap-2"><span className="truncate">{a.action}</span><span className="shrink-0 text-charcoal/50">{fmtDate(a.created_at)}</span></li>)}</ul>
        </Card>
      </div>
    </div>
  );
}
