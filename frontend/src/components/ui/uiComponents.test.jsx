import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./accordion";
import { Alert, AlertDescription, AlertTitle } from "./alert";
import { AspectRatio } from "./aspect-ratio";
import { Avatar, AvatarFallback } from "./avatar";
import { Badge } from "./badge";
import { Button } from "./button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Label } from "./label";
import { Progress } from "./progress";
import { Separator } from "./separator";
import { Skeleton } from "./skeleton";
import { Switch } from "./switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { Textarea } from "./textarea";
import { Toggle } from "./toggle";
import { cn } from "@/lib/utils";

const render = async (node) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(node));
  return { container, unmount: () => act(async () => root.unmount()) };
};

describe("shared UI primitives", () => {
  test("combines utility classes with Tailwind conflict resolution", () => {
    expect(cn("p-2 text-sm", false && "hidden", "p-4")).toBe("text-sm p-4");
  });

  test("forwards form labels and variant classes while keeping button actions interactive", async () => {
    const onClick = jest.fn();
    const { container, unmount } = await render(
      <>
        <Label htmlFor="email">Email address</Label>
        <Input id="email" type="email" className="w-64" placeholder="name@example.test" />
        <Textarea aria-label="Notes" className="min-h-24" />
        <Button variant="outline" size="sm" onClick={onClick}>Save changes</Button>
        <Button asChild variant="link"><a href="/shop">Browse collection</a></Button>
        <Badge variant="destructive">Needs attention</Badge>
        <Alert variant="destructive"><AlertTitle>Unable to save</AlertTitle><AlertDescription>Try again.</AlertDescription></Alert>
      </>,
    );
    expect(container.querySelector("label").getAttribute("for")).toBe("email");
    expect(container.querySelector("input").type).toBe("email");
    expect(container.querySelector("textarea").className).toContain("min-h-24");
    expect(container.querySelector("button").className).toContain("border-input");
    expect(container.querySelector("a[href='/shop']").className).toContain("underline-offset-4");
    expect(container.querySelector('[role="alert"]').textContent).toContain("Try again.");
    expect(container.querySelectorAll("div").length).toBeGreaterThan(0);
    await act(async () => container.querySelector("button").click());
    expect(onClick).toHaveBeenCalledTimes(1);
    await unmount();
  });

  test("preserves card composition, aspect ratio, loading skeleton, and progress value", async () => {
    const { container, unmount } = await render(
      <>
        <Card><CardHeader><CardTitle>Order details</CardTitle><CardDescription>Review before sending</CardDescription></CardHeader>
          <CardContent>Item summary</CardContent><CardFooter>Ready</CardFooter></Card>
        <AspectRatio ratio={16 / 9} data-testid="preview-ratio"><span>Preview</span></AspectRatio>
        <Skeleton data-testid="loading-placeholder" className="h-8" />
        <Progress value={40} aria-label="Upload progress" />
      </>,
    );
    expect(container.textContent).toContain("Review before sending");
    expect(container.textContent).toContain("Item summary");
    expect(container.querySelector('[data-testid="preview-ratio"]').style.position).toBe("absolute");
    expect(container.querySelector('[data-testid="loading-placeholder"]').className).toContain("h-8");
    expect(container.querySelector('[role="progressbar"] [style*="translateX"]').style.transform).toBe("translateX(-60%)");
    await unmount();
  });

  test("updates checkboxes, switches, and toggles using their accessible controls", async () => {
    const onCheckedChange = jest.fn();
    const onSwitch = jest.fn();
    const onToggle = jest.fn();
    const { container, unmount } = await render(
      <>
        <Checkbox aria-label="Terms" onCheckedChange={onCheckedChange} />
        <Switch aria-label="Notifications" onCheckedChange={onSwitch} />
        <Toggle aria-label="Bold" onPressedChange={onToggle} variant="outline">B</Toggle>
      </>,
    );
    const checkbox = container.querySelector('[role="checkbox"]');
    const toggle = container.querySelector('[role="switch"]');
    const button = container.querySelector('[aria-label="Bold"]');
    await act(async () => {
      checkbox.click();
      toggle.click();
      button.click();
    });
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(onSwitch).toHaveBeenCalledWith(true);
    expect(onToggle).toHaveBeenCalledWith(true);
    await unmount();
  });

  test("shows tab and accordion content only for the selected or expanded section", async () => {
    const { container, unmount } = await render(
      <>
        <Tabs defaultValue="summary">
          <TabsList><TabsTrigger value="summary">Summary</TabsTrigger><TabsTrigger value="history">History</TabsTrigger></TabsList>
          <TabsContent value="summary">Current summary</TabsContent><TabsContent value="history">Earlier changes</TabsContent>
        </Tabs>
        <Accordion type="single" collapsible>
          <AccordionItem value="shipping"><AccordionTrigger>Shipping details</AccordionTrigger><AccordionContent>Ships in five days</AccordionContent></AccordionItem>
        </Accordion>
        <Avatar><AvatarFallback>AP</AvatarFallback></Avatar>
        <Separator decorative={false} orientation="vertical" />
      </>,
    );
    expect(container.textContent).toContain("Current summary");
    expect(container.textContent).not.toContain("Earlier changes");
    expect(container.querySelector('[aria-label="separator"]')).toBeNull();
    const historyTab = [...container.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === "History");
    await act(async () => {
      historyTab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      historyTab.focus();
    });
    expect(container.textContent).toContain("Earlier changes");
    await act(async () => container.querySelector('[data-state="closed"] button').click());
    expect(container.textContent).toContain("Ships in five days");
    expect(container.querySelector('[role="separator"]').getAttribute("aria-orientation")).toBe("vertical");
    expect(container.textContent).toContain("AP");
    await unmount();
  });
});
