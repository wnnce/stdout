import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

/**
 * A panel that slides in from the left over a subtle backdrop; clicking the backdrop closes it.
 * Lives under `components/ui/` because it renders a backdrop.
 */
export function Drawer({
  open,
  label,
  onClose,
  children,
}: {
  open: boolean;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="drawer-backdrop"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            className="fixed inset-0 z-30 bg-overlay"
          />
          <motion.aside
            key="drawer"
            initial={{ x: -24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -24, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            aria-label={label}
            className="fixed inset-y-0 left-0 z-40 flex w-72 max-w-full flex-col border-r border-border-subtle bg-surface shadow-popover"
          >
            {children}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
