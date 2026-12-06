import { resolve } from "node:path";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = `http://${process.env.HOST ?? "127.0.0.1"}:${process.env.PORT ?? 4322}`;

export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
  resolve: { alias: { "@": resolve(import.meta.dirname, "src/client") } },
  // Development: the SPA on :5173, the API proxied to the Bun server.
  server: { host: process.env.HOST ?? "127.0.0.1", port: 5173, proxy: { "/api": api } },
  // A local tool on the tailnet: one large editor chunk is fine, and Mermaid's layout engines
  // are separate chunks loaded only when a diagram is edited.
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 2000 },
});
