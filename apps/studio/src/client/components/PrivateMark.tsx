import { Lock } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * The lock beside a private category: solid when it is private by itself (it stays private
 * once the category above turns public), faint when only the category above makes it private.
 */
export function PrivateMark({ own, inherited }: { own: boolean; inherited: boolean }) {
  const label = own ? (inherited ? "私密（上级也私密）" : "私密") : "私密（由上级决定）";
  return (
    <Lock
      className={cn("size-3 shrink-0", own ? "text-fg-muted" : "text-fg-faint opacity-70")}
      aria-label={label}
    />
  );
}
