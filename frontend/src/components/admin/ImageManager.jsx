import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Star, Trash2, RefreshCw, Upload } from "lucide-react";
import { adminApi, errMsg } from "@/lib/api";
import { MediaImg } from "@/components/store/MediaImg";
import { checkFile } from "./ui";

const MAX = 5;

export const ImageManager = ({ product, onChange }) => {
  const [images, setImages] = useState(product.images || []);
  const [status, setStatus] = useState("");
  const addRef = useRef();
  const replaceRef = useRef();
  const [replacing, setReplacing] = useState(null);
  const sync = (p) => { setImages(p.images); onChange(p); };

  const upload = async (files) => {
    const list = Array.from(files);
    if (images.length + list.length > MAX) return toast.error(`A product can have at most ${MAX} images (${MAX - images.length} slot(s) left)`);
    for (const [i, f] of list.entries()) {
      const bad = checkFile(f);
      if (bad) { toast.error(`${f.name}: ${bad}`); continue; }
      setStatus(`Uploading ${i + 1} of ${list.length}…`);
      const fd = new FormData(); fd.append("file", f); fd.append("alt", product.name);
      try { const r = await adminApi.post(`/products/${product.id}/images`, fd); sync(r.data); } catch (e) { toast.error(`${f.name}: ${errMsg(e)}`); }
    }
    setStatus("");
  };
  const replace = async (f) => {
    const bad = checkFile(f);
    if (bad) return toast.error(bad);
    setStatus("Replacing…");
    const fd = new FormData(); fd.append("file", f);
    try { const r = await adminApi.post(`/products/${product.id}/images/${replacing}/replace`, fd); sync(r.data); toast.success("Image replaced"); } catch (e) { toast.error(errMsg(e)); }
    setStatus(""); setReplacing(null);
  };
  const save = async (next) => {
    try { const r = await adminApi.put(`/products/${product.id}/images`, { images: next }); sync(r.data); } catch (e) { toast.error(errMsg(e)); }
  };
  const move = (i, d) => { const n = [...images]; [n[i], n[i + d]] = [n[i + d], n[i]]; save(n); };

  return (
    <div data-testid="admin-image-manager">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-charcoal/60" data-testid="admin-image-count">{images.length} / {MAX} images · first image is the cover</p>
        <input ref={addRef} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" data-testid="admin-image-upload-input" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
        <input ref={replaceRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" data-testid="admin-image-replace-input" onChange={(e) => { e.target.files[0] && replace(e.target.files[0]); e.target.value = ""; }} />
        <button type="button" className="btn-dark py-2" disabled={images.length >= MAX || !!status} onClick={() => addRef.current.click()} data-testid="admin-image-upload-button"><Upload className="h-4 w-4" /> Upload images</button>
      </div>
      {status && <p className="mb-3 text-sm text-olive" data-testid="admin-image-upload-status">{status}</p>}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {images.map((im, i) => (
          <div key={im.media_id} className="rounded-md border border-line bg-white p-2" data-testid={`admin-image-item-${i}`}>
            <div className="relative"><MediaImg id={im.media_id} alt={im.alt} className="aspect-square w-full rounded" />
              {i === 0 && <span className="absolute left-1 top-1 rounded-full bg-charcoal px-2 py-0.5 text-[10px] text-ivory" data-testid="admin-image-cover-badge">Cover</span>}</div>
            <input aria-label="Alt text" defaultValue={im.alt} onBlur={(e) => e.target.value !== im.alt && save(images.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))} className="admin-input mt-2 py-1 text-xs" placeholder="Alt text" data-testid={`admin-image-alt-${i}`} />
            <div className="mt-2 flex justify-between">
              <button type="button" aria-label="Move left" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 hover:bg-cream disabled:opacity-30" data-testid={`admin-image-left-${i}`}><ArrowLeft className="h-4 w-4" /></button>
              <button type="button" aria-label="Set as cover" disabled={i === 0} onClick={() => save([im, ...images.filter((_, j) => j !== i)])} className="rounded p-1 hover:bg-cream disabled:opacity-30" data-testid={`admin-image-cover-${i}`}><Star className="h-4 w-4" /></button>
              <button type="button" aria-label="Replace" onClick={() => { setReplacing(im.media_id); replaceRef.current.click(); }} className="rounded p-1 hover:bg-cream" data-testid={`admin-image-replace-${i}`}><RefreshCw className="h-4 w-4" /></button>
              <button type="button" aria-label="Delete" onClick={() => window.confirm("Remove this image?") && save(images.filter((_, j) => j !== i))} className="rounded p-1 text-red-700 hover:bg-red-50" data-testid={`admin-image-delete-${i}`}><Trash2 className="h-4 w-4" /></button>
              <button type="button" aria-label="Move right" disabled={i === images.length - 1} onClick={() => move(i, 1)} className="rounded p-1 hover:bg-cream disabled:opacity-30" data-testid={`admin-image-right-${i}`}><ArrowRight className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
      </div>
      {!images.length && <p className="rounded-md border border-dashed border-line p-8 text-center text-sm text-charcoal/50">No images yet. JPEG, PNG or WEBP up to 8 MB.</p>}
    </div>
  );
};
