import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
  Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious,
} from "./carousel";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut,
} from "./command";
import {
  ContextMenu, ContextMenuCheckboxItem, ContextMenuContent, ContextMenuItem, ContextMenuLabel,
  ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuSeparator, ContextMenuShortcut, ContextMenuTrigger,
} from "./context-menu";
import {
  Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger,
} from "./drawer";
import {
  Menubar, MenubarCheckboxItem, MenubarContent, MenubarItem, MenubarLabel, MenubarMenu, MenubarRadioGroup,
  MenubarRadioItem, MenubarSeparator, MenubarShortcut, MenubarSub, MenubarSubContent, MenubarSubTrigger, MenubarTrigger,
} from "./menubar";
import {
  NavigationMenu, NavigationMenuContent, NavigationMenuIndicator, NavigationMenuItem, NavigationMenuLink,
  NavigationMenuList, NavigationMenuTrigger,
} from "./navigation-menu";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "./resizable";
import { Toaster } from "./sonner";

const mockCarouselApi = {
  canScrollPrev: () => true,
  canScrollNext: () => true,
  scrollPrev: jest.fn(),
  scrollNext: jest.fn(),
  on: jest.fn(),
  off: jest.fn(),
};

jest.mock("embla-carousel-react", () => ({
  __esModule: true,
  default: () => [jest.fn(), mockCarouselApi],
}));
jest.mock("next-themes", () => ({ useTheme: () => ({ theme: "dark" }) }));
jest.mock("sonner", () => ({
  Toaster: ({ theme, position, className }) => <div data-testid="sonner-root" data-theme={theme} data-position={position} className={className} />,
}));
jest.mock("react-resizable-panels", () => ({
  PanelGroup: ({ children, direction, ...props }) => <div data-panel-group={direction} {...props}>{children}</div>,
  Panel: ({ children, defaultSize, ...props }) => <div data-panel={defaultSize} {...props}>{children}</div>,
  PanelResizeHandle: ({ children, ...props }) => <div role="separator" {...props}>{children}</div>,
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  global.DOMRect = class {
    constructor(x = 0, y = 0, width = 0, height = 0) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
      this.top = y;
      this.right = x + width;
      this.bottom = y + height;
      this.left = x;
    }

    static fromRect(rect = {}) {
      return new global.DOMRect(rect.x, rect.y, rect.width, rect.height);
    }
  };
});

const render = async (node) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(node));
  return {
    container,
    unmount: () => act(async () => {
      root.unmount();
      container.remove();
    }),
  };
};

describe("interactive shared UI primitives", () => {
  test("carousel arrows and keyboard navigation call the carousel API", async () => {
    const setApi = jest.fn();
    const { container, unmount } = await render(
      <Carousel setApi={setApi} orientation="vertical">
        <CarouselContent><CarouselItem>First view</CarouselItem></CarouselContent>
        <CarouselPrevious /><CarouselNext />
      </Carousel>,
    );
    const [previous, next] = container.querySelectorAll("button");
    expect(container.querySelector('[aria-roledescription="slide"]').className).toContain("pt-4");
    await act(async () => {
      previous.click();
      next.click();
      container.firstChild.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      container.firstChild.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(setApi).toHaveBeenCalledWith(mockCarouselApi);
    expect(mockCarouselApi.scrollPrev).toHaveBeenCalledTimes(2);
    expect(mockCarouselApi.scrollNext).toHaveBeenCalledTimes(2);
    expect(mockCarouselApi.on).toHaveBeenCalledWith("select", expect.any(Function));
    await unmount();
  });

  test("command palette supports grouped selection and empty search feedback", async () => {
    const { container, unmount } = await render(
      <Command>
        <CommandInput aria-label="Search commands" />
        <CommandList>
          <CommandEmpty>No matching command</CommandEmpty>
          <CommandGroup heading="Catalog">
            <CommandItem value="products">Products<CommandShortcut>⌘P</CommandShortcut></CommandItem>
            <CommandSeparator />
            <CommandItem value="orders">Orders</CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>,
    );
    expect(container.textContent).toContain("Products");
    expect(container.textContent).toContain("⌘P");
    await act(async () => {
      const input = container.querySelector("input");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "missing");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("No matching command");
    await unmount();
  });

  test("context menu exposes item, checkbox, radio, label, and shortcut actions", async () => {
    const { container, unmount } = await render(
      <ContextMenu>
        <ContextMenuTrigger>Product card</ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuLabel inset>Product actions</ContextMenuLabel>
          <ContextMenuItem inset>Open product</ContextMenuItem>
          <ContextMenuCheckboxItem checked>Featured</ContextMenuCheckboxItem>
          <ContextMenuSeparator />
          <ContextMenuRadioGroup value="draft"><ContextMenuRadioItem value="draft">Draft</ContextMenuRadioItem></ContextMenuRadioGroup>
          <ContextMenuShortcut>⌘O</ContextMenuShortcut>
        </ContextMenuContent>
      </ContextMenu>,
    );
    await act(async () => container.querySelector('[data-state="closed"]').dispatchEvent(new MouseEvent("contextmenu", {
      bubbles: true, clientX: 20, clientY: 20,
    })));
    expect(document.body.textContent).toContain("Product actions");
    expect(document.body.textContent).toContain("Open product");
    expect(document.body.textContent).toContain("Featured");
    expect(document.body.textContent).toContain("Draft");
    await unmount();
  });

  test("drawer, menubar, and navigation menu reveal their nested actions", async () => {
    const { container, unmount } = await render(
      <>
        <Drawer open shouldScaleBackground={false}>
          <DrawerTrigger>Open drawer</DrawerTrigger>
          <DrawerContent><DrawerHeader><DrawerTitle>Material options</DrawerTitle><DrawerDescription>Choose a filament.</DrawerDescription></DrawerHeader>
            <DrawerFooter><DrawerClose>Close drawer</DrawerClose></DrawerFooter></DrawerContent>
        </Drawer>
        <Menubar value="file">
          <MenubarMenu value="file"><MenubarTrigger>File</MenubarTrigger><MenubarContent>
            <MenubarLabel inset>Workspace</MenubarLabel><MenubarItem inset>New project<MenubarShortcut>⌘N</MenubarShortcut></MenubarItem>
            <MenubarCheckboxItem checked>Show sidebar</MenubarCheckboxItem><MenubarSeparator />
            <MenubarRadioGroup value="list"><MenubarRadioItem value="list">List view</MenubarRadioItem></MenubarRadioGroup>
            <MenubarSub><MenubarSubTrigger inset>More</MenubarSubTrigger><MenubarSubContent><MenubarItem>Preferences</MenubarItem></MenubarSubContent></MenubarSub>
          </MenubarContent></MenubarMenu>
        </Menubar>
        <NavigationMenu value="collections">
          <NavigationMenuList><NavigationMenuItem value="collections"><NavigationMenuTrigger>Collections</NavigationMenuTrigger>
            <NavigationMenuContent><NavigationMenuLink href="/shop">Browse shop</NavigationMenuLink></NavigationMenuContent>
          </NavigationMenuItem></NavigationMenuList><NavigationMenuIndicator />
        </NavigationMenu>
        <ResizablePanelGroup direction="horizontal"><ResizablePanel defaultSize={50}>Left panel</ResizablePanel><ResizableHandle /><ResizablePanel defaultSize={50}>Right panel</ResizablePanel></ResizablePanelGroup>
      </>,
    );

    expect(document.body.textContent).toContain("Material options");
    expect(document.body.textContent).toContain("New project");
    expect(document.body.textContent).toContain("List view");
    const collections = [...container.querySelectorAll("button")].find((button) => button.textContent.includes("Collections"));
    await act(async () => collections.click());
    expect(document.body.textContent).toContain("Browse shop");
    expect(container.querySelectorAll('[data-panel-group="horizontal"]')).toHaveLength(1);
    await unmount();
  });

  test("sonner toaster follows the active theme and caller position", async () => {
    const { container, unmount } = await render(<Toaster position="bottom-right" />);
    const toaster = container.querySelector('[data-testid="sonner-root"]');
    expect(toaster.getAttribute("data-theme")).toBe("dark");
    expect(toaster.getAttribute("data-position")).toBe("bottom-right");
    await unmount();
  });
});
