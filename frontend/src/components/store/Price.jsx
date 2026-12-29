export const Price = ({ price, size = "sm", testid = "product-card-price" }) => {
  if (!price) return null;
  const big = size === "lg";
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span data-testid={testid} className={`font-display font-semibold ${big ? "text-3xl" : "text-base"}`}>{price.formatted}</span>
      {price.original_formatted && (
        <span data-testid={`${testid}-original`} className={`text-charcoal/50 line-through ${big ? "text-lg" : "text-sm"}`}>
          {price.original_formatted}
        </span>
      )}
      {price.is_discounted && big && (
        <span data-testid="price-savings" className="rounded-full bg-olive px-2.5 py-0.5 text-xs font-medium text-white">
          Save {price.savings_formatted} ({price.savings_percent}%)
        </span>
      )}
    </div>
  );
};

export const PriceNote = ({ price, tax }) => {
  if (!price) return null;
  const parts = [];
  if (price.pricing_kind === "converted") parts.push(`Approximate conversion from ${price.base_currency}. Final price confirmed on WhatsApp.`);
  if (price.pricing_kind === "regional") parts.push(`Regional price for ${price.currency}.`);
  if (price.fallback) parts.push(`Shown in ${price.currency}; ${price.requested_currency} pricing is unavailable right now.`);
  if (tax?.mode === "inclusive") parts.push(tax.note || "Prices include applicable taxes.");
  if (tax?.mode === "exclusive") parts.push(tax.note || "Prices exclude taxes.");
  if (!parts.length) return null;
  return <p data-testid="price-note" className="text-xs text-charcoal/60">{parts.join(" ")}</p>;
};
