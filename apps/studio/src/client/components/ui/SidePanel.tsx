import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { IconButton } from "./IconButton";

/**
 * Right-hand inspector panel: docks alongside the workspace at xl+ and slides over a subtle
 * backdrop on narrower screens. Lives under `components/ui/` because it renders a backdrop.
 */
export function SidePanel({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="side-panel-backdrop"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            className="fixed inset-0 z-30 bg-overlay xl:hidden"
          />
          <motion.aside
            key="side-panel"
            initial={{ x: 24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 24, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            aria-label={title}
            className="fixed inset-y-0 right-0 z-40 flex w-84 max-w-full flex-col border-l border-border-subtle bg-surface shadow-popover xl:z-30 xl:shadow-none"
          >
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-border-subtle px-4">
              <h2 className="text-small font-semibold text-fg">{title}</h2>
              <IconButton size="sm" label="关闭" icon={<X />} onClick={onClose} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
