import { useMemo, useState } from "react";
import { toast } from "sonner";
import { MessageCircle } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export const EnquiryDialog = ({ open, onOpenChange, product, variant, qty, colour, price }) => {
  const [message, setMessage] = useState("");
  const [coupon, setCoupon] = useState("");
  const [phone, setPhone] = useState("");
  const [couponInfo, setCouponInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const idem = useMemo(() => crypto.randomUUID(), [open]); // eslint-disable-line

  const checkCoupon = async () => {
    try {
      const r = await api.post("/coupons/validate", { code: coupon, product_id: product.id, quantity: qty });
      setCouponInfo(r.data);
    } catch (e) { setCouponInfo(null); toast.error(errMsg(e)); }
  };

  const submit = async () => {
    setBusy(true);
    const popup = window.open("", "_blank");
    try {
      const r = await api.post("/enquiries", { product_id: product.id, variant_id: variant?.id || null, quantity: qty,
        options: colour ? { colour } : {}, message, phone, coupon_code: coupon || null }, { headers: { "Idempotency-Key": idem } });
      setDone(r.data);
      if (r.data.whatsapp_url) { if (popup) popup.location.href = r.data.whatsapp_url; else window.location.href = r.data.whatsapp_url; }
      else { popup?.close(); toast.message("Enquiry saved. The studio's WhatsApp number isn't set up yet — we'll contact you."); }
    } catch (e) { popup?.close(); toast.error(errMsg(e)); }
    setBusy(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setDone(null); }}>
      <DialogContent className="max-w-md bg-ivory" data-testid="product-detail-modal">
        <DialogTitle className="font-display">{done ? "Enquiry sent" : "Enquire on WhatsApp"}</DialogTitle>
        <DialogDescription>{done ? `Reference ${done.reference}. This is an enquiry, not a confirmed order.` : "We'll open WhatsApp with your enquiry pre-filled."}</DialogDescription>
        {done ? (
          <div className="space-y-3" data-testid="enquiry-success">
            {done.whatsapp_url && <a href={done.whatsapp_url} target="_blank" rel="noopener noreferrer" className="btn-dark w-full" data-testid="enquiry-open-whatsapp"><MessageCircle className="h-4 w-4" /> Open WhatsApp again</a>}
            <p className="text-xs text-charcoal/60">You can see this enquiry in your account.</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-md border border-line bg-white p-3 text-sm">
              <p className="font-medium">{product.name}{variant ? ` — ${variant.name}` : ""}</p>
              <p className="text-charcoal/60">Qty {qty}{colour ? ` · ${colour}` : ""} · {price.formatted} each</p>
            </div>
            <label className="block text-sm">Your WhatsApp number (optional)
              <input data-testid="enquiry-phone-input" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9+ ()-]/g, ""))} maxLength={20} inputMode="tel" placeholder="+91 …" className="admin-input mt-1" />
            </label>
            <label className="block text-sm">Message (optional)
              <textarea data-testid="enquiry-message-input" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1500} rows={3} className="admin-input mt-1" placeholder="Delivery city, timing, custom requests…" />
            </label>
            <div className="flex gap-2">
              <input data-testid="enquiry-coupon-input" value={coupon} onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setCouponInfo(null); }} placeholder="Coupon code" className="admin-input" />
              <button type="button" onClick={checkCoupon} disabled={!coupon} className="btn-line px-4 py-2" data-testid="enquiry-coupon-check">Check</button>
            </div>
            {couponInfo && <p className="text-xs text-olive" data-testid="enquiry-coupon-result">Requested discount {couponInfo.requested_discount_formatted} — subject to confirmation by the studio.</p>}
            <button onClick={submit} disabled={busy} className="btn-dark w-full" data-testid="product-detail-whatsapp-enquiry-submit">
              <MessageCircle className="h-4 w-4" /> {busy ? "Sending…" : "Send enquiry"}
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
