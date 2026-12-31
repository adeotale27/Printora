import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { ColourPicker } from "./ColourPicker";
import { Card, Check, Field, Input, MediaPicker, PageHeader, Pill, Table, Textarea, checkFile, fromLocalInput, toLocalInput } from "./ui";
import { adminApi } from "@/lib/api";

const render = async (node) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(node));
  return {
    container,
    unmount: () => act(async () => root.unmount()),
  };
};

describe("admin shared controls", () => {
  test("validates the supported image formats and size limit", () => {
    expect(checkFile({ type: "image/jpeg", size: 8 * 1024 * 1024 })).toBeNull();
    expect(checkFile({ type: "image/gif", size: 100 })).toMatch(/Only JPEG/);
    expect(checkFile({ type: "image/png", size: 8 * 1024 * 1024 + 1 })).toMatch(/8 MB/);
  });

  test("keeps colour selections unique, supports custom names, and removes chips", async () => {
    const Harness = () => {
      const [value, setValue] = useState("Ivory");
      return <ColourPicker value={value} onChange={setValue} />;
    };
    const { container, unmount } = await render(<Harness />);
    expect(container.querySelector('[data-testid="admin-colour-chip-ivory"]')).not.toBeNull();
    await act(async () => container.querySelector('[data-testid="admin-colour-custom-add"]').click());
    expect(container.querySelectorAll('[data-testid^="admin-colour-chip-"]')).toHaveLength(1);
    const sand = container.querySelector('[data-testid="admin-colour-preset-sand"]');
    await act(async () => sand.click());
    expect(container.querySelector('[data-testid="admin-colour-chip-sand"]')).not.toBeNull();
    const input = container.querySelector('[data-testid="admin-colour-custom-input"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "  Moss  ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      container.querySelector('[data-testid="admin-colour-custom-add"]').click();
    });
    expect(container.querySelector('[data-testid="admin-colour-chip-moss"]')).not.toBeNull();
    await act(async () => container.querySelector('[aria-label="Remove Ivory"]').click());
    expect(container.querySelector('[data-testid="admin-colour-chip-ivory"]')).toBeNull();
    await unmount();
  });

  test("renders readable pill states and a semantic table with its supplied columns", async () => {
    const { container, unmount } = await render(
      <><Pill s="in_discussion" testid="status" /><Pill s="unknown" testid="unknown" />
        <Table head={["Name", "Status"]} testid="records"><tr><td>Order 7</td><td>New</td></tr></Table></>,
    );
    expect(container.querySelector('[data-testid="status"]').textContent).toBe("in discussion");
    expect(container.querySelector('[data-testid="unknown"]').className).toContain("bg-cream");
    expect(container.querySelectorAll('[data-testid="records"] th')).toHaveLength(2);
    expect(container.querySelector('[data-testid="records"]').textContent).toContain("Order 7");
    await unmount();
  });

  test("renders admin form primitives with accessible labels and optional sections", async () => {
    const onChange = jest.fn();
    const { container, unmount } = await render(
      <>
        <PageHeader title="Products" sub="Manage the catalog"><button>Add</button></PageHeader>
        <Field label="Name" hint="Shown to customers"><Input aria-label="Product name" /></Field>
        <Field label="Description"><Textarea aria-label="Description" /></Field>
        <Check label="Published" checked onChange={onChange} testid="published" />
        <Card title="Inventory" action={<button>Save</button>}>Ready</Card>
      </>,
    );
    expect(container.querySelector('[data-testid="admin-page-title"]').textContent).toBe("Products");
    expect(container.textContent).toContain("Shown to customers");
    expect(container.querySelector("input[aria-label='Product name']").className).toContain("admin-input");
    expect(container.querySelector("textarea").getAttribute("rows")).toBe("4");
    const checkbox = container.querySelector('[data-testid="published"]');
    expect(checkbox.checked).toBe(true);
    await act(async () => checkbox.click());
    expect(onChange).toHaveBeenCalledWith(false);
    expect(container.textContent).toContain("Inventory");
    await unmount();
  });

  test("converts local datetime values to and from ISO strings", () => {
    expect(toLocalInput("")).toBe("");
    expect(toLocalInput("2026-03-04T10:00:00Z")).toMatch(/^2026-03-04T/);
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("2026-03-04T10:00")).toBe(new Date("2026-03-04T10:00").toISOString());
  });

  test("rejects unsupported media and sends accepted uploads with their purpose", async () => {
    const onChange = jest.fn();
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: { id: "media-1" } });
    const { container, unmount } = await render(
      <MediaPicker value={null} onChange={onChange} purpose="product" label="Cover" testid="product-cover" />,
    );
    const input = container.querySelector('[data-testid="product-cover-input"]');
    const dispatchFile = async (file) => {
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    };
    await dispatchFile(new File(["gif"], "cover.gif", { type: "image/gif" }));
    expect(post).not.toHaveBeenCalled();
    await dispatchFile(new File(["png"], "cover.png", { type: "image/png" }));
    expect(post).toHaveBeenCalledWith("/media", expect.any(FormData));
    expect(post.mock.calls[0][1].get("purpose")).toBe("product");
    expect(onChange).toHaveBeenCalledWith("media-1");
    await unmount();
  });
});
