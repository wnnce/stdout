import "./styles/globals.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { queryClient } from "./api/queries";
import { ConfirmHost } from "./components/ui/ConfirmDialog";
import { Toaster } from "./components/ui/Toast";
import { router } from "./router";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        {/* Animations follow the system's "reduce motion" setting. */}
        <MotionConfig reducedMotion="user">
          <RouterProvider router={router} />
          <ConfirmHost />
          <Toaster />
        </MotionConfig>
      </QueryClientProvider>
    </StrictMode>,
  );
}
