import { useRef, useState } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { adminApi, errMsg } from "@/lib/api";
import { MediaImg } from "@/components/store/MediaImg";

export const PageHeader = ({ title, sub, children }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div><h1 className="text-2xl font-semibold sm:text-3xl" data-testid="admin-page-title">{title}</h1>{sub && <p className="mt-1 text-sm text-charcoal/60">{sub}</p>}</div>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);

export const Field = ({ label, hint, children, className = "" }) => (
  <label className={`block text-sm ${className}`}><span className="mb-1 block font-medium text-charcoal/80">{label}</span>{children}
    {hint && <span className="mt-1 block text-xs text-charcoal/50">{hint}</span>}</label>
);

export const Input = (props) => <input {...props} className={`admin-input ${props.className || ""}`} />;
export const Textarea = (props) => <textarea rows={4} {...props} className={`admin-input ${props.className || ""}`} />;

export const Check = ({ label, checked, onChange, testid }) => (
  <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" data-testid={testid} checked={!!checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#242522]" />{label}</label>
);

const PILL = { new: "bg-[#EAEFEB] text-[#3D5A42]", contacted: "bg-[#EBF2F7] text-[#2B5270]", in_discussion: "bg-[#F7EFE6] text-[#82501F]",
  confirmed: "bg-[#E8F2EC] text-[#1F6B3D]", closed: "bg-[#F0EFEB] text-[#5E5F5A]", published: "bg-[#E8F2EC] text-[#1F6B3D]",
  draft: "bg-[#F7EFE6] text-[#82501F]", archived: "bg-[#F0EFEB] text-[#5E5F5A]", active: "bg-[#E8F2EC] text-[#1F6B3D]",
  scheduled: "bg-[#EBF2F7] text-[#2B5270]", paused: "bg-[#F7EFE6] text-[#82501F]", ended: "bg-[#F0EFEB] text-[#5E5F5A]",
  blocked: "bg-red-50 text-red-700", ok: "bg-[#E8F2EC] text-[#1F6B3D]", failed: "bg-red-50 text-red-700" };
export const Pill = ({ s, testid }) => <span data-testid={testid} className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${PILL[s] || "bg-cream"}`}>{String(s || "").replace("_", " ")}</span>;

export const Card = ({ title, children, className = "", action }) => (
  <section className={`card-flat p-4 sm:p-6 ${className}`}>
    {title && <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-display font-semibold">{title}</h2>{action}</div>}
    {children}
  </section>
);

// Validates locally (type/size) for fast feedback; the server re-validates real image content.
export const checkFile = (f) => {
  if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return "Only JPEG, PNG or WEBP images are allowed";
  if (f.size > 8 * 1024 * 1024) return "Image must be 8 MB or smaller";
  return null;
};

export const MediaPicker = ({ value, onChange, purpose = "content", label = "Image", testid = "media-picker" }) => {
  const ref = useRef();
  const [busy, setBusy] = useState(false);
  const upload = async (f) => {
    const bad = checkFile(f);
    if (bad) return toast.error(bad);
    setBusy(true);
    const fd = new FormData();
    fd.append("file", f); fd.append("purpose", purpose);
    try { const r = await adminApi.post("/media", fd); onChange(r.data.id); toast.success("Image uploaded"); } catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <div className="flex items-center gap-3">
      <MediaImg id={value} alt={label} className="h-16 w-16 rounded border border-line" />
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" data-testid={`${testid}-input`} onChange={(e) => e.target.files[0] && upload(e.target.files[0])} />
      <button type="button" className="btn-line px-3 py-1.5 text-xs" disabled={busy} onClick={() => ref.current.click()} data-testid={`${testid}-button`}><Upload className="h-3 w-3" /> {busy ? "Uploading…" : value ? "Replace" : "Upload"}</button>
      {value && <button type="button" className="text-xs text-red-700" onClick={() => onChange(null)}>Remove</button>}
    </div>
  );
};

export const Table = ({ head, children, testid }) => (
  <div className="overflow-x-auto rounded-md border border-line bg-white" data-testid={testid}>
    <table className="w-full min-w-[640px] text-sm"><thead className="bg-cream/60 text-left text-xs uppercase tracking-wider text-charcoal/60"><tr>{head.map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-line">{children}</tbody></table>
  </div>
);

export const toLocalInput = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
export const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
