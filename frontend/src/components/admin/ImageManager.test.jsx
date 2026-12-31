import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ImageManager } from "./ImageManager";
import { adminApi } from "@/lib/api";

const mountImages = async (images) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(
    <ImageManager product={{ id: "p-1", name: "Print", images }} onChange={() => {}} />,
  ));
  return { container, root };
};

describe("ImageManager", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("moves an image to the cover position and removes an image after confirmation", async () => {
    jest.spyOn(adminApi, "put").mockImplementation((path, payload) => Promise.resolve({ data: { images: payload.images } }));
    jest.spyOn(window, "confirm").mockReturnValue(true);
    const images = [{ media_id: "one", alt: "First" }, { media_id: "two", alt: "Second" }];
    const { container, root } = await mountImages(images);

    await act(async () => container.querySelector('[data-testid="admin-image-cover-1"]').click());
    expect(adminApi.put).toHaveBeenLastCalledWith("/products/p-1/images", { images: [images[1], images[0]] });
    expect(container.querySelector('[data-testid="admin-image-item-0"] [data-testid="admin-image-cover-badge"]')).not.toBeNull();

    await act(async () => container.querySelector('[data-testid="admin-image-delete-1"]').click());
    expect(window.confirm).toHaveBeenCalledWith("Remove this image?");
    expect(adminApi.put).toHaveBeenLastCalledWith("/products/p-1/images", { images: [images[1]] });
    expect(container.querySelectorAll('[data-testid^="admin-image-item-"]')).toHaveLength(1);
    await act(async () => root.unmount());
  });
});
