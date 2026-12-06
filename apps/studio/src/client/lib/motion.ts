import type { MotionProps } from "motion/react";

/**
 * Rows of a list: they slide in when added, fade out when removed, and glide to their new place
 * when others come or go. Used with `AnimatePresence initial={false}`, so a list that is simply
 * shown does not animate every row.
 */
export const listItemMotion = {
  layout: "position",
  initial: { opacity: 0, y: -4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, transition: { duration: 0.12 } },
  transition: { duration: 0.18, ease: "easeOut" },
} satisfies MotionProps;
