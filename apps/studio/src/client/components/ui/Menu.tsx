import { DropdownMenu } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;
export const MenuSub = DropdownMenu.Sub;

const contentClass =
  "z-50 min-w-44 rounded-lg border border-border bg-canvas p-1 shadow-popover outline-none";

export function MenuContent({
  className,
  sideOffset = 6,
  align = "start",
  ...props
}: ComponentProps<typeof DropdownMenu.Content>) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        sideOffset={sideOffset}
        align={align}
        className={cn(contentClass, className)}
        {...props}
      />
    </DropdownMenu.Portal>
  );
}

const itemClass =
  "flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-small text-fg outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-hover [&_svg]:size-4 [&_svg]:text-fg-muted";

export function MenuItem({
  className,
  danger,
  ...props
}: ComponentProps<typeof DropdownMenu.Item> & { danger?: boolean }) {
  return (
    <DropdownMenu.Item
      className={cn(itemClass, danger && "text-danger-text [&_svg]:text-danger-text", className)}
      {...props}
    />
  );
}

export function MenuSubTrigger({
  className,
  ...props
}: ComponentProps<typeof DropdownMenu.SubTrigger>) {
  return <DropdownMenu.SubTrigger className={cn(itemClass, className)} {...props} />;
}

export function MenuSubContent({
  className,
  ...props
}: ComponentProps<typeof DropdownMenu.SubContent>) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.SubContent sideOffset={4} className={cn(contentClass, className)} {...props} />
    </DropdownMenu.Portal>
  );
}

export function MenuSeparator({
  className,
  ...props
}: ComponentProps<typeof DropdownMenu.Separator>) {
  return (
    <DropdownMenu.Separator className={cn("my-1 h-px bg-border-subtle", className)} {...props} />
  );
}

export function MenuLabel({ className, ...props }: ComponentProps<typeof DropdownMenu.Label>) {
  return (
    <DropdownMenu.Label
      className={cn("px-2 py-1 text-caption text-fg-faint", className)}
      {...props}
    />
  );
}
