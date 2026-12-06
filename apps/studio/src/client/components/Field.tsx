import type { ReactNode } from "react";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as children
    <label className="block space-y-1.5">
      <span className="text-small font-medium">{label}</span>
      {children}
      {hint ? <span className="block text-caption text-fg-faint">{hint}</span> : null}
    </label>
  );
}
