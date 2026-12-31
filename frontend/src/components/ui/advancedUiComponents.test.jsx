import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
  Breadcrumb, BreadcrumbEllipsis, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "./breadcrumb";
import { Calendar } from "./calendar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible";
import {
  Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious,
} from "./pagination";
import { RadioGroup, RadioGroupItem } from "./radio-group";
import { ScrollArea, ScrollBar } from "./scroll-area";
import { Slider } from "./slider";
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "./table";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "./popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "./alert-dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "./form";
import { Input } from "./input";
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "./input-otp";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "./sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";
import { useForm } from "react-hook-form";

jest.mock("react-day-picker", () => ({
  DayPicker: ({ onSelect }) => <button data-testid="calendar-day" onClick={() => onSelect(new Date(2026, 0, 15))}>January 15</button>,
}));

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = jest.fn();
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

describe("additional shared UI primitives", () => {
  test("composes breadcrumbs, pagination, table, and scroll regions semantically", async () => {
    const { container, unmount } = await render(
      <>
        <Breadcrumb><BreadcrumbList>
          <BreadcrumbItem><BreadcrumbLink href="/shop" asChild><a href="/shop">Shop</a></BreadcrumbLink></BreadcrumbItem>
          <BreadcrumbSeparator /><BreadcrumbEllipsis /><BreadcrumbItem><BreadcrumbPage>Vases</BreadcrumbPage></BreadcrumbItem>
        </BreadcrumbList></Breadcrumb>
        <Pagination><PaginationContent>
          <PaginationItem><PaginationPrevious href="?page=1" /></PaginationItem>
          <PaginationItem><PaginationLink href="?page=2" isActive>2</PaginationLink></PaginationItem>
          <PaginationItem><PaginationEllipsis /></PaginationItem>
          <PaginationItem><PaginationNext href="?page=3" /></PaginationItem>
        </PaginationContent></Pagination>
        <ScrollArea data-testid="scroll-region"><p>Scrollable collection</p><ScrollBar orientation="horizontal" /></ScrollArea>
        <Table><TableCaption>Recent requests</TableCaption>
          <TableHeader><TableRow><TableHead>Object</TableHead></TableRow></TableHeader>
          <TableBody><TableRow><TableCell>Vase</TableCell></TableRow></TableBody>
          <TableFooter><TableRow><TableCell>1 request</TableCell></TableRow></TableFooter>
        </Table>
      </>,
    );

    expect(container.querySelector('[aria-label="breadcrumb"]').textContent).toContain("Vases");
    expect(container.querySelector('[aria-label="pagination"] [aria-current="page"]').textContent).toBe("2");
    expect(container.querySelector('[data-testid="scroll-region"]').textContent).toContain("Scrollable collection");
    expect(container.querySelector("caption").textContent).toBe("Recent requests");
    expect(container.querySelector("tfoot").textContent).toContain("1 request");
    await unmount();
  });

  test("supports calendar selection, collapsible content, and choice controls", async () => {
    const onSelect = jest.fn();
    const { container, unmount } = await render(
      <>
        <Calendar mode="single" month={new Date(2026, 0, 1)} selected={new Date(2026, 0, 15)} onSelect={onSelect} />
        <Collapsible defaultOpen>
          <CollapsibleTrigger>More options</CollapsibleTrigger>
          <CollapsibleContent>Extra details</CollapsibleContent>
        </Collapsible>
        <RadioGroup defaultValue="blue" aria-label="Color">
          <RadioGroupItem value="blue" aria-label="Blue" /><RadioGroupItem value="green" aria-label="Green" />
        </RadioGroup>
        <Slider aria-label="Quantity" defaultValue={[25]} max={100} />
        <ToggleGroup type="single" defaultValue="left" aria-label="Alignment">
          <ToggleGroupItem value="left" aria-label="Left">Left</ToggleGroupItem>
          <ToggleGroupItem value="right" aria-label="Right">Right</ToggleGroupItem>
        </ToggleGroup>
      </>,
    );

    expect(container.textContent).toContain("Extra details");
    expect(container.querySelector('[aria-label="Blue"]').getAttribute("data-state")).toBe("checked");
    expect(container.querySelector('[role="slider"]').getAttribute("aria-valuenow")).toBe("25");
    expect(container.querySelector('[aria-label="Left"]').getAttribute("data-state")).toBe("on");
    const selectedDay = container.querySelector('[data-testid="calendar-day"]');
    expect(selectedDay).not.toBeNull();
    await act(async () => selectedDay.click());
    expect(onSelect).toHaveBeenCalled();
    await unmount();
  });

  test("opens popover and select content and commits the selected option", async () => {
    const onValueChange = jest.fn();
    const { container, unmount } = await render(
      <>
        <Popover open>
          <PopoverAnchor /><PopoverTrigger>Choose a date</PopoverTrigger>
          <PopoverContent>Calendar controls</PopoverContent>
        </Popover>
        <Select defaultOpen onValueChange={onValueChange}>
          <SelectTrigger aria-label="Material"><SelectValue placeholder="Choose material" /></SelectTrigger>
          <SelectContent><SelectItem value="resin">Resin</SelectItem><SelectItem value="pla">PLA</SelectItem></SelectContent>
        </Select>
      </>,
    );

    expect(document.body.textContent).toContain("Calendar controls");
    const resinOption = document.body.querySelector('[role="option"]');
    expect(resinOption).not.toBeNull();
    expect(resinOption.textContent).toBe("Resin");
    await act(async () => {
      resinOption.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      resinOption.click();
    });
    expect(onValueChange).toHaveBeenCalledWith("resin");
    await unmount();
  });

  test("connects form labels and validation messages to the registered control", async () => {
    function FormHarness() {
      const methods = useForm({ defaultValues: { email: "" } });
      return (
        <Form {...methods}>
          <form onSubmit={methods.handleSubmit(() => {})}>
            <FormField
              control={methods.control}
              name="email"
              rules={{ required: "Email is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl><Input {...field} /></FormControl>
                  <FormDescription>Use your sign-in email.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <button type="submit">Save</button>
          </form>
        </Form>
      );
    }

    const { container, unmount } = await render(<FormHarness />);
    const input = container.querySelector("input");
    expect(input.id).toBeTruthy();
    expect(input.getAttribute("aria-describedby")).toContain("form-item-description");
    await act(async () => container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(container.textContent).toContain("Email is required");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    await unmount();
  });

  test("renders OTP slots and an accessible alert dialog confirmation flow", async () => {
    const onOpenChange = jest.fn();
    const onValueChange = jest.fn();
    const { container, unmount } = await render(
      <>
        <InputOTP maxLength={4} value="12" onChange={onValueChange} aria-label="Verification code">
          <InputOTPGroup><InputOTPSlot index={0} /><InputOTPSlot index={1} /></InputOTPGroup>
          <InputOTPSeparator />
          <InputOTPGroup><InputOTPSlot index={2} /><InputOTPSlot index={3} /></InputOTPGroup>
        </InputOTP>
        <AlertDialog open onOpenChange={onOpenChange}>
          <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>Delete request?</AlertDialogTitle><AlertDialogDescription>This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction>Delete</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>,
    );

    expect(container.querySelector('[aria-label="Verification code"]')).not.toBeNull();
    expect(document.body.textContent).toContain("Delete request?");
    expect(document.body.textContent).toContain("This cannot be undone.");
    await act(async () => document.body.querySelector('[role="alertdialog"] button').click());
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await unmount();
  });

  test("renders sheet content and opens tooltip details", async () => {
    const { container, unmount } = await render(
      <>
        <Sheet open>
          <SheetTrigger>Open details</SheetTrigger>
          <SheetContent side="left">
            <SheetHeader><SheetTitle>Request details</SheetTitle><SheetDescription>Review the request.</SheetDescription></SheetHeader>
            <SheetFooter><SheetClose>Close details</SheetClose></SheetFooter>
          </SheetContent>
        </Sheet>
        <TooltipProvider delayDuration={0}>
          <Tooltip open><TooltipTrigger>Help</TooltipTrigger><TooltipContent>Additional guidance</TooltipContent></Tooltip>
        </TooltipProvider>
      </>,
    );

    expect(document.body.textContent).toContain("Request details");
    expect(document.body.textContent).toContain("Review the request.");
    expect(document.body.textContent).toContain("Additional guidance");
    expect(container.textContent).toContain("Help");
    await unmount();
  });
});
