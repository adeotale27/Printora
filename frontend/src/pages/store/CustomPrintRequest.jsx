import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ImagePlus, Ruler, Sparkles, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api, errMsg } from "@/lib/api";
import { useSite } from "@/context/SiteContext";
import { trackEvent } from "@/lib/analytics";

const PALETTE = [
  ["Ivory", "#F2EEE6"], ["Charcoal", "#343330"], ["Sand", "#C8B99C"],
  ["Olive", "#7C8066"], ["Terracotta", "#B86B4B"], ["Blue", "#7D99A6"],
];
const MAX_IMAGES = 3;
const MAX_COMPRESSED_BYTES = 1_200_000;

const initialForm = {
  name: "", email: "", phone: "", location: "", objectName: "", intendedUse: "", constraints: "", description: "",
  quantity: "1", width: "", height: "", depth: "", flexible: true, material: "Not sure",
  customColor: "", finish: "Not sure", timeline: "Flexible", budget: "not_sure",
};

const makeWebp = async (file) => {
  if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) {
    throw new Error("Choose an image smaller than 20 MB.");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("This image could not be opened."));
    });
    for (const edge of [1800, 1500, 1200]) {
      const ratio = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.84, 0.72, 0.62]) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
        if (blob?.size <= MAX_COMPRESSED_BYTES) {
          const filename = file.name.replace(/\.[^.]+$/, "") || "reference";
          return new File([blob], `${filename}.webp`, { type: "image/webp" });
        }
      }
    }
    throw new Error("This image is too large to attach. Try a smaller image.");
  } finally {
    URL.revokeObjectURL(url);
  }
};

const Field = ({ label, hint, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-sm font-medium">{label}</span>
    {children}
    {hint && <span className="mt-1.5 block text-xs leading-relaxed text-charcoal/55">{hint}</span>}
  </label>
);

const inputClass = "w-full rounded-md border border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-olive focus:ring-2 focus:ring-olive/10";

const SectionHeading = ({ number, title, subtitle }) => (
  <div className="mb-6 flex gap-4">
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-charcoal text-xs text-ivory">{number}</span>
    <div><h2 className="font-serif text-xl sm:text-2xl">{title}</h2><p className="mt-1 text-sm text-charcoal/55">{subtitle}</p></div>
  </div>
);

export default function CustomPrintRequest() {
  const { currency } = useSite();
  const [form, setForm] = useState(initialForm);
  const [colors, setColors] = useState([]);
  const [images, setImages] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState("");
  const fileInput = useRef(null);
  const imagesRef = useRef(images);
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const budgetAmount = (value) => `${currency.symbol}${value.toLocaleString("en-US")}`;
  const budgets = [
    ["not_sure", "Not sure"],
    ["under_1000", `Under ${budgetAmount(1000)}`],
    ["1000_3000", `${budgetAmount(1000)}–${budgetAmount(3000)}`],
    ["3000_10000", `${budgetAmount(3000)}–${budgetAmount(10000)}`],
    ["10000_plus", `${budgetAmount(10000)}+`],
  ];

  useEffect(() => { imagesRef.current = images; }, [images]);
  useEffect(() => () => imagesRef.current.forEach(({ preview }) => URL.revokeObjectURL(preview)), []);
  useEffect(() => {
    const started = form.objectName || form.description;
    if (!started || complete) return;
    const handleUnload = () => trackEvent("custom_print.request_abandoned", { has_object_name: !!form.objectName, has_description: !!form.description });
    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, [form.objectName, form.description, complete]);

  const addImages = async (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selected.length) return;
    const available = MAX_IMAGES - images.length;
    setUploading(true);
    setError(selected.length > available ? `You can attach up to ${MAX_IMAGES} reference images.` : "");
    const added = [];
    for (const file of selected.slice(0, available)) {
      try {
        const compressed = await makeWebp(file);
        added.push({ file: compressed, preview: URL.createObjectURL(compressed), name: file.name });
      } catch (issue) {
        setError(issue.message);
      }
    }
    setImages((current) => [...current, ...added]);
    setUploading(false);
  };

  const removeImage = (index) => {
    setImages((current) => {
      URL.revokeObjectURL(current[index].preview);
      return current.filter((_, position) => position !== index);
    });
  };

  const toggleColor = (color) => setColors((current) =>
    current.includes(color) ? current.filter((value) => value !== color) : current.length < 5 ? [...current, color] : current);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.flexible && [form.width, form.height, form.depth].some((value) => !value)) {
      setError("Enter width, height and depth, or choose that you are not sure yet.");
      return;
    }
    const data = new FormData();
    const values = {
      name: form.name, email: form.email, phone: form.phone, location: form.location,
      object_name: form.objectName, intended_use: form.intendedUse, constraints: form.constraints, description: form.description,
      quantity: form.quantity, dimensions_flexible: String(form.flexible), material: form.material,
      colors: colors.join(","), custom_color: form.customColor, finish: form.finish,
      timeline: form.timeline, budget: form.budget,
    };
    Object.entries(values).forEach(([key, value]) => data.append(key, value));
    if (!form.flexible) {
      data.append("width_mm", form.width);
      data.append("height_mm", form.height);
      data.append("depth_mm", form.depth);
    }
    images.forEach(({ file }) => data.append("reference_images", file));
    setSubmitting(true);
    try {
      const response = await api.post("/public/custom-print-requests", data);
      setComplete(response.data.reference);
      trackEvent("custom_print.request_submitted", { reference: response.data.reference });
      images.forEach(({ preview }) => URL.revokeObjectURL(preview));
      setImages([]);
    } catch (issue) {
      setError(errMsg(issue));
    } finally {
      setSubmitting(false);
    }
  };

  if (complete) {
    return (
      <section className="container-x flex min-h-[65vh] items-center justify-center py-16" data-testid="custom-print-success">
        <div className="max-w-xl text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-olive/10 text-olive"><Check className="h-6 w-6" /></span>
          <p className="eyebrow mt-6">Request received</p>
          <h1 className="mt-2 font-serif text-4xl sm:text-5xl">We’ll take it from here.</h1>
          <p className="mt-4 leading-relaxed text-charcoal/65">Your brief is with our studio. We’ll review the shape, materials and references, then get back to you with the next steps.</p>
          <p className="mt-6 inline-flex rounded-full border border-line bg-white px-4 py-2 text-sm">Reference <strong className="ml-2">{complete}</strong></p>
          <Link to="/track-request" state={{ reference: complete, email: form.email }} className="btn-dark mx-auto mt-6">Track request progress <ArrowRight className="h-4 w-4" /></Link>
          <button className="btn-line mx-auto mt-8" onClick={() => { setComplete(""); setForm(initialForm); setColors([]); }}>Send another request</button>
        </div>
      </section>
    );
  }

  return (
    <div data-testid="custom-print-page">
      <section className="bg-cream">
        <div className="container-x grid gap-8 py-14 sm:py-20 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="max-w-3xl">
            <p className="eyebrow mb-4">Made around your idea</p>
            <h1 className="font-serif text-4xl leading-[1.05] sm:text-6xl">Have an object in mind?</h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-charcoal/65 sm:text-lg">Tell us what you’re imagining. A sketch, a photo, a few measurements or just a clear description is enough to start a conversation with the studio.</p>
          </div>
          <div className="flex items-center gap-3 text-sm text-charcoal/60"><span className="flex h-10 w-10 items-center justify-center rounded-full border border-charcoal/15"><Sparkles className="h-4 w-4" /></span>Thoughtful, made-to-order printing</div>
        </div>
      </section>

      <div className="container-x grid gap-10 py-12 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-16 lg:py-16">
        <form onSubmit={submit} className="space-y-12" data-testid="custom-print-form">
          <section>
            <SectionHeading number="01" title="The idea" subtitle="Describe the object and what it needs to do." />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="What should we call it?">
                <input required maxLength={120} className={inputClass} value={form.objectName} onChange={update("objectName")} placeholder="e.g. Desk cable organiser" data-testid="custom-print-object-name" />
              </Field>
              <Field label="How many do you need?">
                <input type="number" min="1" max="50" required className={inputClass} value={form.quantity} onChange={update("quantity")} />
              </Field>
              <Field label="What will it be used for?" hint="A little context helps us recommend the right material.">
                <input maxLength={500} className={inputClass} value={form.intendedUse} onChange={update("intendedUse")} placeholder="Home, display, a moving part…" />
              </Field>
              <Field label="Any special constraints?" hint="For example, must fit a specific space or hold a particular weight.">
                <input maxLength={500} className={inputClass} value={form.constraints} onChange={update("constraints")} placeholder="Optional" />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Describe your idea" hint="Include the shape, important details, how it should fit or work, and anything that must not change.">
                  <textarea required minLength={10} maxLength={3000} rows={5} className={`${inputClass} resize-y`} value={form.description} onChange={update("description")} placeholder="The more detail you share, the more useful our first reply can be…" data-testid="custom-print-description" />
                </Field>
              </div>
            </div>
          </section>

          <section className="border-t border-line pt-10">
            <SectionHeading number="02" title="Size & build" subtitle="If you don’t know exact measurements yet, that’s completely fine." />
            <div className="mb-5 flex items-center gap-3 rounded-md bg-cream/70 p-4">
              <input id="dimensions-flexible" type="checkbox" checked={form.flexible} onChange={(event) => setForm((current) => ({ ...current, flexible: event.target.checked }))} className="h-4 w-4 accent-charcoal" />
              <label htmlFor="dimensions-flexible" className="text-sm">I’m not sure about the exact size yet</label>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {[["width", "Width"], ["height", "Height"], ["depth", "Depth"]].map(([key, label]) => (
                <Field key={key} label={`${label} (mm)`}>
                  <input type="number" min="1" max="2000" step="0.1" disabled={form.flexible} className={`${inputClass} disabled:bg-cream/50 disabled:text-charcoal/40`} value={form[key]} onChange={update(key)} placeholder="e.g. 80" />
                </Field>
              ))}
            </div>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <Field label="Material preference">
                <select className={inputClass} value={form.material} onChange={update("material")}>{["Not sure", "PLA", "PETG", "ABS", "TPU", "Resin"].map((item) => <option key={item}>{item}</option>)}</select>
              </Field>
              <Field label="Surface finish">
                <select className={inputClass} value={form.finish} onChange={update("finish")}>{["Not sure", "Matte", "Smooth", "Gloss"].map((item) => <option key={item}>{item}</option>)}</select>
              </Field>
            </div>
          </section>

          <section className="border-t border-line pt-10">
            <SectionHeading number="03" title="Colour & references" subtitle="Choose a palette or bring your own reference images." />
            <fieldset>
              <legend className="mb-3 text-sm font-medium">Colours you have in mind <span className="font-normal text-charcoal/50">(choose up to five)</span></legend>
              <div className="flex flex-wrap gap-2">
                {PALETTE.map(([label, shade]) => {
                  const selected = colors.includes(label);
                  return <button type="button" key={label} aria-pressed={selected} onClick={() => toggleColor(label)} className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs transition ${selected ? "border-charcoal bg-charcoal text-white" : "border-line bg-white hover:border-charcoal/40"}`}>
                    <span className="h-4 w-4 rounded-full border border-charcoal/15" style={{ backgroundColor: shade }} />{label}
                  </button>;
                })}
              </div>
            </fieldset>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <Field label="Custom colour" hint="Pick a colour or enter a name, code or reference.">
                <div className="flex gap-2"><input aria-label="Custom colour picker" type="color" value={form.customColor.startsWith("#") ? form.customColor : "#7C8066"} onChange={(event) => setForm((current) => ({ ...current, customColor: event.target.value }))} className="h-12 w-14 cursor-pointer rounded border border-line bg-white p-1" />
                  <input className={inputClass} maxLength={80} value={form.customColor} onChange={update("customColor")} placeholder="e.g. Pantone 7527 C" /></div>
              </Field>
              <Field label="Timing">
                <select className={inputClass} value={form.timeline} onChange={update("timeline")}>{["Flexible", "Within 2 weeks", "Within a month", "No rush"].map((item) => <option key={item}>{item}</option>)}</select>
              </Field>
            </div>
            <div className="mt-5">
              <Field label="Budget range" hint="A rough range helps us suggest a practical approach.">
                <select className={`${inputClass} sm:max-w-sm`} value={form.budget} onChange={update("budget")}>{budgets.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              </Field>
            </div>
            <div className="mt-6">
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={addImages} />
              <div className="mb-3 flex items-center justify-between gap-3"><p className="text-sm font-medium">Reference images <span className="font-normal text-charcoal/50">(optional, up to 3)</span></p><span className="text-xs text-charcoal/50">JPG, PNG or WebP</span></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {images.map((image, index) => <div key={image.preview} className="relative aspect-square overflow-hidden rounded-md bg-cream">
                  <img src={image.preview} alt={`Reference ${index + 1}: ${image.name}`} className="h-full w-full object-cover" />
                  <button type="button" aria-label={`Remove ${image.name}`} onClick={() => removeImage(index)} className="absolute right-2 top-2 rounded-full bg-charcoal p-1.5 text-white"><X className="h-4 w-4" /></button>
                </div>)}
                {images.length < MAX_IMAGES && <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} className="flex aspect-square flex-col items-center justify-center gap-2 rounded-md border border-dashed border-charcoal/25 bg-cream/50 text-sm text-charcoal/65 hover:border-olive hover:text-charcoal disabled:opacity-50">
                  <ImagePlus className="h-5 w-5" />{uploading ? "Preparing…" : "Add a reference"}
                </button>}
              </div>
              <p className="mt-2 text-xs text-charcoal/50">Images are automatically optimised for a clear, reliable upload. A sketch, product photo or marked-up measurement all help.</p>
            </div>
          </section>

          <section className="border-t border-line pt-10">
            <SectionHeading number="04" title="Where to reach you" subtitle="We’ll follow up to discuss feasibility and a quote." />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Your name"><input required maxLength={120} className={inputClass} value={form.name} onChange={update("name")} autoComplete="name" /></Field>
              <Field label="Email"><input required type="email" maxLength={254} className={inputClass} value={form.email} onChange={update("email")} autoComplete="email" /></Field>
              <Field label="Phone / WhatsApp" hint="Optional, but useful if you prefer a quick discussion."><input type="tel" maxLength={40} className={inputClass} value={form.phone} onChange={update("phone")} autoComplete="tel" /></Field>
              <Field label="City or region"><input maxLength={120} className={inputClass} value={form.location} onChange={update("location")} autoComplete="address-level2" placeholder="Optional" /></Field>
            </div>
          </section>

          {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" data-testid="custom-print-error">{error}</p>}
          <div className="border-t border-line pt-6">
            <button type="submit" disabled={submitting || uploading} className="btn-dark min-w-52 justify-center disabled:cursor-not-allowed disabled:opacity-60" data-testid="custom-print-submit">
              {submitting ? "Sending your brief…" : <>Send your request <ArrowRight className="h-4 w-4" /></>}
            </button>
            <p className="mt-3 text-xs text-charcoal/50">No payment is taken at this stage. We’ll review your request before confirming a quote.</p>
          </div>
        </form>

        <aside className="self-start lg:sticky lg:top-24">
          <div className="rounded-md bg-charcoal p-6 text-ivory sm:p-8">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-sand"><Ruler className="h-4 w-4" /></span>
            <p className="eyebrow mt-6 text-sand">A good starting point</p>
            <h2 className="mt-2 font-serif text-2xl">A few details go a long way.</h2>
            <ul className="mt-5 space-y-4 text-sm leading-relaxed text-ivory/70">
              {["What it should do and where it will be used", "Approximate size or what it needs to fit", "Colour, texture and any must-have details", "A sketch or photo from more than one angle"].map((tip) => <li key={tip} className="flex gap-3"><Check className="mt-0.5 h-4 w-4 shrink-0 text-sand" />{tip}</li>)}
            </ul>
          </div>
          <div className="mt-4 rounded-md border border-line p-6">
            <p className="eyebrow mb-2">What happens next</p>
            <p className="text-sm leading-relaxed text-charcoal/65">The studio checks your brief, follows up if anything needs clarifying, then shares a quote and estimated turnaround. Printing starts only after you approve.</p>
          </div>
          <div className="mt-4 rounded-md border border-line p-6">
            <p className="eyebrow mb-2">Already sent a request?</p>
            <p className="text-sm leading-relaxed text-charcoal/65">Check its current stage with your reference and email.</p>
            <Link to="/track-request" className="mt-3 inline-flex items-center gap-2 text-sm font-medium underline">Track a request <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </aside>
      </div>
      <section className="border-t border-line py-12 sm:py-16" aria-labelledby="custom-print-faq-title">
        <div className="container-x grid gap-8 lg:grid-cols-[250px_1fr]">
          <div><p className="eyebrow mb-2">Before you start</p><h2 id="custom-print-faq-title" className="font-serif text-3xl">Materials & delivery</h2></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <article className="rounded-md border border-line bg-white p-5"><h3 className="font-medium">Which material is best?</h3><p className="mt-2 text-sm leading-relaxed text-charcoal/65">PLA suits decorative objects, PETG or ABS may suit tougher parts, TPU suits flexibility, and resin suits fine detail. Final suitability is confirmed by the studio.</p></article>
            <article className="rounded-md border border-line bg-white p-5"><h3 className="font-medium">How long does it take?</h3><p className="mt-2 text-sm leading-relaxed text-charcoal/65">Most requests are reviewed before a quote is confirmed. Printing commonly follows the approved quote, then packing and delivery depend on location and courier availability.</p></article>
            <article className="rounded-md border border-line bg-white p-5"><h3 className="font-medium">Do you print food-safe or load-bearing parts?</h3><p className="mt-2 text-sm leading-relaxed text-charcoal/65">Every use case is reviewed separately. Contact us for safety-critical, waterproof, outdoor, heat, food or weight-bearing requirements.</p></article>
            <article className="rounded-md border border-line bg-white p-5"><h3 className="font-medium">Will I approve the quote first?</h3><p className="mt-2 text-sm leading-relaxed text-charcoal/65">Yes. You receive an estimated scope and quote before printing starts. If measurements or feasibility change, the studio will confirm the revised plan.</p></article>
          </div>
        </div>
      </section>
    </div>
  );
}
