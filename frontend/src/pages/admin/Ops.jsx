import { Fragment, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { adminApi, errMsg, fmtDate } from "@/lib/api";
import { Card, PageHeader, Pill, Table } from "@/components/admin/ui";
import { ReleaseNotes } from "@/components/admin/ReleaseNotes";

export function Audit() {
  const [type, setType] = useState(""); const [page, setPage] = useState(1); const [open, setOpen] = useState(null);
  const qc = useQueryClient();
  const { data, refetch } = useQuery({ queryKey: ["admin", "audit", type, page], queryFn: () => adminApi.get("/audit", { params: { entity_type: type, page } }).then((r) => r.data) });
  const restore = async (id) => { if (!window.confirm("Restore the previous state of this change?")) return; try { await adminApi.post(`/audit/${id}/restore`); toast.success("Restored"); refetch(); qc.invalidateQueries({ queryKey: ["admin"] }); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div>
      <PageHeader title="Activity log" sub="Every administrative change, with before/after values." />
      <select className="admin-input mb-4 w-auto" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} data-testid="admin-audit-filter">
        <option value="">All</option>{["product", "category", "campaign", "coupon", "enquiry", "customer", "article", "site_content", "site_settings", "media", "admin"].map((t) => <option key={t} value={t}>{t}</option>)}</select>
      <Table head={["When", "Admin", "Action", "Entity", "Request", ""]} testid="admin-audit-table">
        {data?.items.map((a) => (<Fragment key={a.id}>
          <tr><td className="px-4 py-2 text-xs">{fmtDate(a.created_at)}</td><td className="px-4 py-2 text-xs">{a.admin_email}</td><td className="px-4 py-2 font-medium">{a.action}</td>
            <td className="px-4 py-2 text-xs">{a.entity_type}</td><td className="px-4 py-2 font-mono text-[10px]">{a.request_id?.slice(0, 10)}</td>
            <td className="px-4 py-2 text-right text-xs"><button className="mr-3 underline" onClick={() => setOpen(open === a.id ? null : a.id)}>Details</button>{a.restorable && ["site_content", "site_settings"].includes(a.entity_type) && <button className="underline" onClick={() => restore(a.id)} data-testid={`admin-audit-restore-${a.id}`}>Restore</button>}</td></tr>
          {open === a.id && <tr key={`${a.id}-d`}><td colSpan={6} className="bg-cream/40 p-4"><div className="grid gap-3 md:grid-cols-2 text-[11px]"><pre className="max-h-64 overflow-auto whitespace-pre-wrap">Before: {JSON.stringify(a.before, null, 1)}</pre><pre className="max-h-64 overflow-auto whitespace-pre-wrap">After: {JSON.stringify(a.after, null, 1)}</pre></div></td></tr>}
        </Fragment>))}
      </Table>
      {data?.pages > 1 && <div className="mt-4 flex gap-2"><button disabled={page === 1} onClick={() => setPage(page - 1)} className="btn-line py-1.5">Previous</button><button disabled={page >= data.pages} onClick={() => setPage(page + 1)} className="btn-line py-1.5">Next</button></div>}
    </div>
  );
}

const Kv = ({ k, v, testid }) => <div className="flex justify-between gap-3 border-b border-line py-1.5 text-sm last:border-0"><span className="text-charcoal/60">{k}</span><span className="text-right font-medium" data-testid={testid}>{v ?? "—"}</span></div>;

export function System() {
  const { data: h } = useQuery({ queryKey: ["admin", "health"], refetchInterval: 15000, queryFn: () => adminApi.get("/system/health").then((r) => r.data) });
  const { data: errs } = useQuery({ queryKey: ["admin", "errors"], queryFn: () => adminApi.get("/system/errors").then((r) => r.data) });
  if (!h) return <div className="h-40 animate-pulse rounded-md bg-cream" />;
  return (
    <div>
      <PageHeader title="System health" sub="Live process metrics since last restart (refreshes every 15s)."><Pill s={h.status === "healthy" ? "ok" : "failed"} testid="admin-health-status" /></PageHeader>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Database"><Kv k="Connected" v={h.database.connected ? "Yes" : "No"} testid="admin-health-db-connected" /><Kv k="Ping" v={`${h.database.ping_ms} ms`} />
          <Kv k="Query p50 / p95 / p99" v={`${h.database.latency_ms.p50} / ${h.database.latency_ms.p95} / ${h.database.latency_ms.p99} ms`} />
          <Kv k="Pool in use" v={`${h.database.pool.in_use} / ${h.database.pool.max_size} (${h.database.pool.utilisation_pct}%)`} /><Kv k="Open connections" v={h.database.pool.open_connections} />
          <Kv k="Commands" v={h.database.commands} /><Kv k="Failed writes" v={h.database.failed_writes} /><Kv k="Slow queries" v={h.database.slow_queries.length} /></Card>
        <Card title="HTTP"><Kv k="Uptime" v={`${Math.round(h.http.uptime_s / 60)} min`} /><Kv k="Requests" v={h.http.requests} testid="admin-health-requests" />
          <Kv k="Latency p50 / p95 / p99" v={`${h.http.latency_ms.p50} / ${h.http.latency_ms.p95} / ${h.http.latency_ms.p99} ms`} />
          {Object.entries(h.http.status).map(([k, v]) => <Kv key={k} k={`HTTP ${k}`} v={v} />)}
          {Object.entries(h.http.events).map(([k, v]) => <Kv key={k} k={k.replace("_", " ")} v={v} />)}</Card>
        <Card title="Process & services"><Kv k="Memory" v={`${h.process.memory_mb} MB`} /><Kv k="CPU" v={`${h.process.cpu_percent}%`} /><Kv k="System memory" v={`${h.process.system_memory_percent}%`} />
          <Kv k="Exchange rates" v={fmtDate(h.exchange_rates_at)} /><Kv k="Media storage" v={h.storage_configured ? "Configured" : "Missing key"} />
          {h.tracing && <><Kv k="Error tracing" v={h.tracing.enabled ? "Configured" : "Local only"} /><Kv k="Tracing provider" v={h.tracing.provider} /><Kv k="Delivery failures" v={h.tracing.delivery_failures} /></>}
          {h.jobs.map((j) => <Kv key={j.name} k={`Job: ${j.name}`} v={<span>{j.last_status || "pending"} · {fmtDate(j.last_run_at)}</span>} />)}</Card>
      </div>
      <Card title="Busiest routes" className="mt-6"><div className="space-y-1 text-xs">{h.http.routes.map((r) => <div key={r.route} className="flex justify-between"><span className="font-mono">{r.route}</span><span>{r.count} req · p95 {r.p95} ms</span></div>)}</div></Card>
      <Card title="Error centre" className="mt-6">
        {!errs?.persisted?.length && !errs?.recent_in_memory?.length ? <p className="text-sm text-charcoal/60" data-testid="admin-errors-empty">No server errors recorded.</p> : (
          <ul className="space-y-1 text-xs" data-testid="admin-errors-list">{[...(errs.recent_in_memory || []), ...(errs.persisted || [])].slice(0, 60).map((e, i) => <li key={i} className="font-mono">{e.at || e.created_at} · {e.status} · {e.method} {e.path} · {e.error} · req {e.request_id}</li>)}</ul>)}
        {h.database.slow_queries.length > 0 && <><h3 className="mb-1 mt-4 text-sm font-medium">Slow queries</h3><ul className="text-xs">{h.database.slow_queries.map((q, i) => <li key={i}>{q.at} · {q.command} · {q.ms} ms</li>)}</ul></>}
      </Card>
    </div>
  );
}

export function Releases() {
  const { data, refetch } = useQuery({ queryKey: ["admin", "releases"], queryFn: () => adminApi.get("/releases").then((r) => r.data) });
  if (!data) return <div className="h-40 animate-pulse rounded-md bg-cream" />;
  const rollback = async (d) => { if (!window.confirm(`Record a rollback request to ${d.commit_sha.slice(0, 8)}? You still run the rollback script on the server.`)) return;
    try { await adminApi.post("/deployments/rollback-request", { commit_sha: d.commit_sha, version: d.version }); toast.success("Rollback request recorded"); refetch(); } catch (e) { toast.error(errMsg(e)); } };
  const c = data.current;
  return (
    <div>
      <PageHeader title="Versions & deployments" sub="Read-only. Source code changes only through GitHub; deployments are recorded by the deploy script." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Running release"><Kv k="Version" v={c.version} testid="admin-release-version" /><Kv k="Commit" v={<span className="font-mono">{c.commit_sha.slice(0, 12)}</span>} testid="admin-release-sha" />
          <Kv k="Commit date" v={fmtDate(c.commit_date)} /><Kv k="Message" v={c.commit_message} /><Kv k="Environment" v={c.environment} /></Card>
        <Card title="Recent commits"><ul className="space-y-1 text-xs">{data.commits.map(([sha, date, msg]) => <li key={sha} className="flex gap-2"><span className="font-mono">{sha}</span><span className="truncate">{msg}</span><span className="ml-auto shrink-0 text-charcoal/50">{fmtDate(date)}</span></li>)}</ul></Card>
      </div>
      <Card title="Deployment history" className="mt-6">
        {!data.deployments.length ? <p className="text-sm text-charcoal/60" data-testid="admin-deployments-empty">No deployment records yet. Script deployments are recorded immediately; Vercel production deployments appear the first time this page is opened, with that first-seen time. Earlier deployments are not backfilled.</p> : (
          <Table head={["When", "Version", "Commit", "Status", "Notes", ""]}>{data.deployments.map((d) => <tr key={d.id}><td className="px-4 py-2 text-xs">{fmtDate(d.created_at)}</td><td className="px-4 py-2">{d.version}</td><td className="px-4 py-2 font-mono text-xs">{d.commit_sha?.slice(0, 10)}</td><td className="px-4 py-2"><Pill s={d.status === "succeeded" ? "ok" : d.status} /></td><td className="px-4 py-2 text-xs">{d.notes}</td><td className="px-4 py-2 text-xs">{d.status === "succeeded" && <button className="underline" onClick={() => rollback(d)}>Roll back to this</button>}</td></tr>)}</Table>)}
      </Card>
      <ReleaseNotes changelog={data.changelog} />
    </div>
  );
}
