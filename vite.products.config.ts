import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { copyFile } from "node:fs/promises";

// Build the public product pages independently of the authenticated application.
// Nginx serves only each subdomain's root from this output; app/API routes stay proxied.
export default defineConfig({
  plugins: [react(), {
    name: "copy-fiscalstack-product-logo",
    async writeBundle() {
      await Promise.all([
        copyFile(
          path.resolve(process.cwd(), "client/public/fiscalstack-landing-logo.webp"),
          path.resolve(process.cwd(), "dist-products/fiscalstack-landing-logo.webp"),
        ),
        copyFile(
          path.resolve(process.cwd(), "client/public/payroll-people-hero.webp"),
          path.resolve(process.cwd(), "dist-products/payroll-people-hero.webp"),
        ),
      ]);
    },
  }],
  base: "/product-pages/",
  root: path.resolve(process.cwd(), "client"),
  publicDir: false,
  resolve: { alias: { "@": path.resolve(process.cwd(), "client/src") } },
  build: {
    outDir: path.resolve(process.cwd(), "dist-products"),
    emptyOutDir: true,
    rollupOptions: { input: {
      payrollAuth: path.resolve(process.cwd(), "client/payroll-auth.html"),
      busAuth: path.resolve(process.cwd(), "client/busticketing-auth.html"),
      payroll: path.resolve(process.cwd(), "client/payroll.html"),
      busticketing: path.resolve(process.cwd(), "client/busticketing.html"),
    } },
  },
  server: { host: "127.0.0.1", port: 5178 },
});
