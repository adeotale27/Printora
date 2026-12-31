import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { API, adminApi, errMsg, fmtDate } from "@/lib/api";
import { Field, PageHeader, Pill, Table, Textarea } from "@/components/admin/ui";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

const STATUSES = [["new", "Submitted"], ["reviewing", "Reviewing"], ["quoted", "Quoted"], ["approved", "Approved"], ["printing", "Printing"], ["shipped", "Shipped"], ["closed", "Closed"]];
const STATUS_LABELS = { new: "Submitted", accepted: "Approved", reviewing: "Reviewing", quoted: "Quoted", approved: "Approved", printing: "Printing", shipped: "Shipped", closed: "Closed" };

function RequestPanel({ request, onUpdated }) {
  const [status, setStatus] = useState(request.status);
  const [note, setNote] = useState("");
  const save = async () => {
    try {
      const { data } = await adminApi.patch(`/custom-print-requests/${request.id}`, { status, note: note || null });
      toast.success("Custom print request updated");
      setNote("");
      onUpdated(data);
    } catch (error) {
      toast.error(errMsg(error));
    }
  };
  const dimensions = request.dimensions_mm;
  const measured = dimensions && !dimensions.flexible && dimensions.width && dimensions.height && dimensions.depth;
  return (
    <div className="space-y-5 text-sm" data-testid="admin-custom-print-panel">
      <div className="rounded border border-line bg-white p-4">
        <p className="font-medium">{request.object_name} · × {request.quantity}</p>
        <p className="mt-1 text-xs text-charcoal/50">{request.reference} · {fmtDate(request.created_at)}</p>
        {request.intended_use && <p className="mt-3"><span className="font-medium">Use: </span>{request.intended_use}</p>}
        <p className="mt-3 whitespace-pre-line leading-relaxed">{request.description}</p>
        {request.constraints && <p className="mt-3 text-charcoal/65"><span className="font-medium text-charcoal">Constraints: </span>{request.constraints}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3 rounded border border-line bg-white p-4">
        <p><span className="block text-xs text-charcoal/50">Dimensions</span>{measured ? `${dimensions.width} × ${dimensions.height} × ${dimensions.depth} mm` : "To be discussed"}</p>
        <p><span className="block text-xs text-charcoal/50">Material</span>{request.material}</p>
        <p><span className="block text-xs text-charcoal/50">Finish</span>{request.finish}</p>
        <p><span className="block text-xs text-charcoal/50">Timing</span>{request.timeline}</p>
        <p className="col-span-2"><span className="block text-xs text-charcoal/50">Budget</span>{request.budget}</p>
        <div className="col-span-2">
          <span className="block text-xs text-charcoal/50">Colour</span>
          <div className="mt-1 flex flex-wrap gap-1">{(request.colors || []).map((color) => <span key={color} className="rounded-full bg-cream px-2.5 py-1 text-xs">{color}</span>)}
            {request.custom_color && <span className="rounded-full bg-cream px-2.5 py-1 text-xs">{request.custom_color}</span>}
            {!request.colors?.length && !request.custom_color && <span>Not specified</span>}</div>
        </div>
      </div>
      <div className="rounded border border-line bg-white p-4">
        <p className="font-medium">{request.customer_name}</p>
        <a className="mt-1 block underline" href={`mailto:${request.customer_email}`}>{request.customer_email}</a>
        {request.customer_phone && <a className="mt-1 block underline" href={`tel:${request.customer_phone}`}>{request.customer_phone}</a>}
        {request.location && <p className="mt-1 text-charcoal/60">{request.location}</p>}
      </div>
      {!!request.reference_media_ids?.length && <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-charcoal/50">Reference images</p>
        <div className="grid grid-cols-3 gap-2">{request.reference_media_ids.map((id) => <a key={id} href={`${API}/admin/custom-print-requests/${request.id}/images/${id}/large`} target="_blank" rel="noopener noreferrer" aria-label="Open full-size reference image">
          <img src={`${API}/admin/custom-print-requests/${request.id}/images/${id}/thumb`} alt="Customer reference" className="aspect-square w-full rounded border border-line object-cover" />
        </a>)}</div>
      </div>}
      <Field label="Review status"><select className="admin-input" value={status} onChange={(event) => setStatus(event.target.value)}>{STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label="Internal note"><Textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note about the review or follow-up" /></Field>
      <button className="btn-dark w-full py-2" onClick={save} data-testid="admin-custom-print-save">Save update</button>
      {!!request.status_history?.length && <section className="border-t border-line pt-4" aria-label="Customer-visible request timeline">
        <h3 className="mb-3 font-medium">Customer timeline</h3>
        <ol className="space-y-2">{request.status_history.map((event, index) => <li key={`${event.status}-${event.at || index}`} className="flex items-start justify-between gap-3 text-xs">
          <span>{STATUS_LABELS[event.status] || event.status}</span>
          <span className="text-right text-charcoal/50">{event.at ? fmtDate(event.at) : "Date not recorded"}</span>
        </li>)}</ol>
      </section>}
      {!!request.notes?.length && <ul className="space-y-2 border-t border-line pt-4">{request.notes.map((item) => <li key={item.id} className="rounded bg-cream p-3 text-xs"><p>{item.text}</p><p className="mt-1 text-charcoal/50">{item.by} · {fmtDate(item.at)}</p></li>)}</ul>}
    </div>
  );
}

export default function CustomPrintRequests() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const query = useQuery({
    queryKey: ["admin", "custom-print-requests", { q, status, page }],
    queryFn: () => adminApi.get("/custom-print-requests", { params: { q, status, page } }).then((response) => response.data),
  });
  const refreshSelected = async (updated) => {
    const result = await query.refetch();
    setSelected(result.data?.items.find((item) => item.id === updated.id) || updated);
  };
  return (
    <div>
      <PageHeader title="Custom print requests" sub="Review briefs, reference images and follow-up notes from customers." />
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="admin-input max-w-xs" placeholder="Search reference, object or customer" value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} data-testid="admin-custom-print-search" />
        {[["", "All"], ...STATUSES].map(([value, label]) => <button key={value} onClick={() => { setStatus(value); setPage(1); }} className={`rounded-full px-3 py-1.5 text-xs ${status === value ? "bg-charcoal text-ivory" : "border border-line bg-white"}`}>
          {label}{value && query.data ? ` (${query.data.counts[value] || 0})` : ""}
        </button>)}
      </div>
      <Table head={["Reference", "Date", "Customer", "Object", "Quantity", "Status"]} testid="admin-custom-print-table">
        {query.data?.items.map((item) => <tr key={item.id} onClick={() => setSelected(item)} className="cursor-pointer hover:bg-cream/40" data-testid={`admin-custom-print-row-${item.reference}`}>
          <td className="px-4 py-2 font-mono text-xs">{item.reference}</td>
          <td className="px-4 py-2 text-xs">{fmtDate(item.created_at)}</td>
          <td className="px-4 py-2">{item.customer_name}<p className="text-xs text-charcoal/50">{item.customer_email}</p></td>
          <td className="px-4 py-2">{item.object_name}</td>
          <td className="px-4 py-2">{item.quantity}</td>
          <td className="px-4 py-2"><Pill s={item.status === "new" ? "submitted" : item.status} /></td>
        </tr>)}
      </Table>
      {query.data && !query.data.items.length && <p className="mt-4 text-sm text-charcoal/60">No custom print requests found.</p>}
      {query.data?.pages > 1 && <div className="mt-4 flex gap-2">{Array.from({ length: query.data.pages }).map((_, index) => <button key={index} onClick={() => setPage(index + 1)} className={`h-8 w-8 rounded text-sm ${page === index + 1 ? "bg-charcoal text-ivory" : "border border-line"}`}>{index + 1}</button>)}</div>}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto bg-ivory sm:max-w-md"><SheetTitle>Request {selected?.reference}</SheetTitle>
          {selected && <div className="mt-5"><RequestPanel key={selected.id} request={selected} onUpdated={refreshSelected} /></div>}
        </SheetContent>
      </Sheet>
    </div>
  );
}
