import type { ReactNode } from "react";

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as children
    <label className="block space-y-1.5">
      <span className="block text-small font-medium text-fg">{label}</span>
      {children}
      {error ? (
        <span className="block text-caption text-danger-text">{error}</span>
      ) : hint ? (
        <span className="block text-caption text-fg-muted">{hint}</span>
      ) : null}
    </label>
  );
}
