import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { Countdown } from "./Countdown";
import { MediaImg } from "./MediaImg";
import { Price, PriceNote } from "./Price";
import { ProductCard } from "./ProductCard";

jest.mock("react-router-dom", () => {
  const React = require("react");
  return { Link: ({ to, ...props }) => React.createElement("a", { href: to, ...props }) };
});

const render = async (node) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(node));
  return {
    container,
    update: (next) => act(async () => root.render(next)),
    unmount: () => act(async () => root.unmount()),
  };
};

describe("store display components", () => {
  test("shows base and discounted prices at the requested size", async () => {
    const { container, unmount } = await render(
      <Price price={{ formatted: "₹800", original_formatted: "₹1,000", is_discounted: true, savings_formatted: "₹200", savings_percent: 20 }} size="lg" />,
    );
    expect(container.querySelector('[data-testid="product-card-price"]').textContent).toBe("₹800");
    expect(container.querySelector('[data-testid="product-card-price-original"]').textContent).toBe("₹1,000");
    expect(container.querySelector('[data-testid="price-savings"]').textContent).toContain("20%");
    await unmount();
  });

  test("renders contextual price notes and omits notes without pricing or tax context", async () => {
    const props = { pricing_kind: "converted", base_currency: "INR", currency: "USD", requested_currency: "USD", fallback: true };
    const { container, update, unmount } = await render(<PriceNote price={props} tax={{ mode: "exclusive" }} />);
    expect(container.textContent).toContain("Approximate conversion from INR");
    expect(container.textContent).toContain("USD pricing is unavailable");
    expect(container.textContent).toContain("Prices exclude taxes.");
    await update(<PriceNote price={{ pricing_kind: "regional", currency: "EUR" }} tax={{ mode: "inclusive", note: "Tax included." }} />);
    expect(container.textContent).toContain("Regional price for EUR.");
    expect(container.textContent).toContain("Tax included.");
    await update(<PriceNote price={null} />);
    expect(container.querySelector('[data-testid="price-note"]')).toBeNull();
    await unmount();
  });

  test("shows the live sale countdown and omits expired campaigns", async () => {
    jest.useFakeTimers();
    const endsAt = new Date(Date.now() + 90061000).toISOString();
    const { container, update, unmount } = await render(<Countdown endsAt={endsAt} dark />);
    expect(container.querySelector('[data-testid="sale-countdown-timer"]')).not.toBeNull();
    expect(container.textContent).toContain("01");
    expect(container.querySelector(".bg-white\\/10")).not.toBeNull();
    await update(<Countdown endsAt={new Date(Date.now() - 1000).toISOString()} />);
    await act(async () => jest.advanceTimersByTime(1000));
    expect(container.querySelector('[data-testid="sale-countdown-timer"]')).toBeNull();
    await unmount();
    jest.useRealTimers();
  });

  test("uses a fallback when a product image is missing or fails to load", async () => {
    const { container, update, unmount } = await render(<MediaImg alt="Missing artwork" />);
    expect(container.querySelector('[aria-label="Missing artwork"]')).not.toBeNull();
    await update(<MediaImg id="media-1" alt="Artwork" eager />);
    const image = container.querySelector("img");
    expect(image.getAttribute("src")).toBe("/api/media/media-1/thumb");
    expect(image.getAttribute("loading")).toBe("eager");
    await act(async () => image.dispatchEvent(new Event("error")));
    expect(container.querySelector('[aria-label="Artwork"]')).not.toBeNull();
    await unmount();
  });

  test("renders product links, stock, swatches, and relevant promotional badges", async () => {
    const product = {
      slug: "linen-print", name: "Linen Print", category: "Wall art", cover: { media_id: "cover", alt: "Print" },
      hover: { media_id: "hover" }, image_count: 3, colours: ["Ivory", "Sand", "Blue", "Pink", "Olive", "Gold"],
      new_arrival: true, bestseller: true, availability: "out_of_stock",
      price: { formatted: "₹800", is_discounted: true, savings_percent: 20 },
    };
    const { container, unmount } = await render(<ProductCard p={product} />);
    const link = container.querySelector('[data-testid="product-card-container"]');
    expect(link.getAttribute("href")).toBe("/product/linen-print");
    expect(container.querySelector('[data-testid="product-card-title"]').textContent).toBe("Linen Print");
    expect(container.querySelector('[data-testid="product-card-image-count"]').textContent).toContain("3");
    expect(container.textContent).toContain("New");
    expect(container.textContent).toContain("Bestseller");
    expect(container.textContent).toContain("Out of stock");
    expect(container.textContent).toContain("+1");
    await unmount();
  });
});
