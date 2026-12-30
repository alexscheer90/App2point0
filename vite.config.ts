import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { readFileSync } from "fs";

// The About card shows this, so it matches the build that a tester installed.
// The server bundle also contains this file, and in a production run the bundle
// sits in dist/ with no package.json beside it, so a missing file must not throw.
const pkg = (() => {
  try {
    return JSON.parse(
      readFileSync(path.resolve(import.meta.dirname, "package.json"), "utf-8"),
    ) as { version?: string };
  } catch {
    return { version: "0.0.0" };
  }
})();

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version ?? "0.0.0"),
    // Optional native build number supplied at build time (for update checks).
    __APP_BUILD__: JSON.stringify((process.env.VITE_APP_BUILD || "").trim()),
  },
  root: path.resolve(import.meta.dirname, "client"),
  // Logos and other images live in the project-level public/ folder. Point Vite
  // at it so they are copied into dist/public and ship inside the phone apps.
  publicDir: path.resolve(import.meta.dirname, "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
});
