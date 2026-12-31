import { Check } from "lucide-react";
import { fmtDate } from "@/lib/api";

const STEPS = [
  ["submitted", "Submitted"],
  ["reviewing", "Reviewing"],
  ["quoted", "Quoted"],
  ["approved", "Approved"],
  ["printing", "Printing"],
  ["shipped", "Shipped"],
];

export default function CustomPrintTimeline({ request }) {
  const closed = request.status === "closed";
  const lastActiveStatus = [...(request.timeline || [])].reverse().find((event) => event.status !== "closed")?.status;
  const activeStatus = closed ? lastActiveStatus || "submitted" : request.status;
  const activeIndex = STEPS.findIndex(([status]) => status === activeStatus);
  const activeLabel = STEPS.find(([status]) => status === activeStatus)?.[1] || "Submitted";
  const eventByStatus = new Map((request.timeline || []).map((event) => [event.status, event]));

  return (
    <section className="card-flat p-5 sm:p-7" aria-labelledby="custom-print-progress-title" data-testid="custom-print-status-timeline">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Request {request.reference}</p>
          <h2 id="custom-print-progress-title" className="mt-1 font-serif text-2xl">{request.object_name}</h2>
          <p className="mt-1 text-sm text-charcoal/60">Quantity: {request.quantity}</p>
        </div>
        <span className="rounded-full bg-cream px-3 py-1 text-xs font-medium">{closed ? "Closed" : activeLabel}</span>
      </div>
      {closed && <p className="mb-5 rounded-md border border-line bg-cream/60 p-3 text-sm text-charcoal/70" role="status">This request is closed. Contact the studio if you need help with it.</p>}
      <ol className="space-y-0">
        {STEPS.map(([status, label], index) => {
          const complete = index < activeIndex || request.status === "shipped";
          const current = index === activeIndex && !closed && request.status !== "shipped";
          const event = eventByStatus.get(status);
          return (
            <li key={status} className="relative flex min-h-16 gap-3" aria-current={current ? "step" : undefined}>
              {index < STEPS.length - 1 && <span className={`absolute left-[13px] top-7 h-full w-px ${complete ? "bg-olive" : "bg-line"}`} aria-hidden="true" />}
              <span className={`z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs ${complete ? "border-olive bg-olive text-white" : current ? "border-charcoal bg-charcoal text-white" : "border-line bg-white text-charcoal/45"}`}>
                {complete ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}
              </span>
              <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3 pb-5">
                <div>
                  <p className={`text-sm ${current ? "font-semibold" : "font-medium"}`}>{label}</p>
                  <p className="mt-0.5 text-xs text-charcoal/50">{current ? "Current step" : complete ? "Completed" : "Up next"}</p>
                </div>
                {event?.at && <time className="shrink-0 text-xs text-charcoal/50" dateTime={event.at}>{fmtDate(event.at)}</time>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
