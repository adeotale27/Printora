import { useState } from "react";
import { X } from "lucide-react";
import { PRESET_COLOURS, Swatch } from "@/lib/colours";

// value/onChange use the editor's comma-separated string so the save payload stays unchanged.
export const ColourPicker = ({ value, onChange }) => {
  const list = value.split(",").map((s) => s.trim()).filter(Boolean);
  const [custom, setCustom] = useState("");
  const set = (next) => onChange([...new Set(next)].join(", "));
  const toggle = (c) => set(list.includes(c) ? list.filter((x) => x !== c) : [...list, c]);
  const add = () => { if (custom.trim()) { set([...list, custom.trim()]); setCustom(""); } };
  return (
    <div className="space-y-3" data-testid="admin-colour-picker">
      <div className="flex flex-wrap gap-2">
        {list.length ? list.map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5 rounded-full border border-charcoal bg-white px-3 py-1 text-xs" data-testid={`admin-colour-chip-${c.toLowerCase()}`}>
            <Swatch name={c} />{c}<button type="button" aria-label={`Remove ${c}`} onClick={() => toggle(c)}><X className="h-3 w-3" /></button>
          </span>
        )) : <span className="text-xs text-charcoal/50">No colours yet — customers won't see a colour choice.</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {PRESET_COLOURS.filter((c) => !list.includes(c)).map((c) => (
          <button key={c} type="button" onClick={() => toggle(c)} data-testid={`admin-colour-preset-${c.toLowerCase()}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-xs text-charcoal/70 hover:border-charcoal/40">
            <Swatch name={c} />+ {c}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
          placeholder="Custom colour name" maxLength={40} className="admin-input" data-testid="admin-colour-custom-input" />
        <button type="button" onClick={add} className="btn-line px-4 py-2 text-xs" data-testid="admin-colour-custom-add">Add</button>
      </div>
    </div>
  );
};
