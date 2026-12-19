import express, { type Express } from "express";
import fs from "fs";
import path from "path";

// Production build uses process.cwd() for path resolution

export function serveStatic(app: Express) {
  const distPath = path.resolve(process.cwd(), "dist", "public");
  const payrollDistPath = path.resolve(process.cwd(), "dist", "payroll-public");
  const appPathFor = (hostname: string) => hostname === "payroll.fiscalstack.co.zw" && fs.existsSync(payrollDistPath) ? payrollDistPath : distPath;
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  const staticOptions = {
    maxAge: "1y",
    immutable: true,
    setHeaders: (res: any, filePath: string) => {
      // Only content-hashed build assets (/assets/*) are truly immutable.
      // Everything else, especially index.html, must revalidate.
      if (!filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
      }
    },
  };
  const publicAssets = express.static(distPath, staticOptions);
  const payrollAssets = express.static(payrollDistPath, staticOptions);
  app.use((req, res, next) => (appPathFor(req.hostname) === payrollDistPath ? payrollAssets : publicAssets)(req, res, next));

  app.use("/assets", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.sendStatus(404);
  });

  // Serve the app shell for client-side navigation.
  app.use("*", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.sendFile(path.resolve(appPathFor(_req.hostname), "index.html"));
  });
}
