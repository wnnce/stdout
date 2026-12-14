import type { BlockColor } from "@blog/document/constants";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

export const COLOR_NAMES: Record<BlockColor, string> = {
  gray: "灰色",
  blue: "蓝色",
  green: "绿色",
  yellow: "黄色",
  orange: "橙色",
  red: "红色",
  purple: "紫色",
};

/** Swatch classes per tint, spelled out so Tailwind sees every class name. */
const SWATCH: Record<BlockColor, { soft: string; text: string }> = {
  gray: { soft: "bg-gray-soft border-gray-line", text: "text-gray-text" },
  blue: { soft: "bg-blue-soft border-blue-line", text: "text-blue-text" },
  green: { soft: "bg-green-soft border-green-line", text: "text-green-text" },
  yellow: { soft: "bg-yellow-soft border-yellow-line", text: "text-yellow-text" },
  orange: { soft: "bg-orange-soft border-orange-line", text: "text-orange-text" },
  red: { soft: "bg-red-soft border-red-line", text: "text-red-text" },
  purple: { soft: "bg-purple-soft border-purple-line", text: "text-purple-text" },
};

/** `soft`: a filled square (backgrounds). `text`: a letter "A" in the color (text colors). */
export function ColorSwatch({
  color,
  kind,
  active,
  label,
  onClick,
}: {
  color: BlockColor;
  kind: "soft" | "text";
  active?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "relative flex size-7 cursor-pointer items-center justify-center rounded-lg border text-small font-semibold transition-[transform,box-shadow] duration-100 outline-none hover:scale-105 focus-visible:ring-2 focus-visible:ring-focus-ring",
        kind === "soft" ? SWATCH[color].soft : cn("border-border bg-canvas", SWATCH[color].text),
        active && "ring-2 ring-border-strong ring-offset-2 ring-offset-elevated",
      )}
    >
      {kind === "text" ? "A" : active ? <Check className="size-3.5 text-fg" /> : null}
    </button>
  );
}
