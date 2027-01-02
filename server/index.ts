import "dotenv/config";
import express, { type Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import { registerRoutes } from "./routes.js";
import { serveStatic } from "./static.js";
import { createServer } from "http";
import { setupSwagger } from "./swagger.js";
import { startRecurringInvoiceWorker, startFiscalDayClosingWorker } from "./jobs.js";
import { startFiscalizationWorker } from "./workers/fiscalization_worker.js";
import { initializeScheduler } from "./scheduler.js";
import { startPlatformCustomerWorker } from "./lib/platform-customers.js";
import { seedGlobalPayrollDefaults } from "./lib/payroll-seeding.js";

import cors from "cors";
import compression from "compression";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { explainClientFaults, forwardAsyncErrors } from "./lib/http-errors.js";

// ... imports

process.on('unhandledRejection', (reason) => {
  console.error('[FATAL] Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught Exception:', err);
});

forwardAsyncErrors();
const app = express();

// We run behind nginx in production. Trust exactly one proxy hop so
// req.protocol / req.ip reflect the original client instead of the
// plain-HTTP hop between nginx and Node. Without this, generated URLs
// come out as http:// and get blocked as mixed content on HTTPS pages.
app.set("trust proxy", 1);

// Restrict CORS in production. Local development can be opened through
// localhost, 127.0.0.1, a desktop shell, or file:// (reported as "null").
// Rejecting those origins made the local UI appear as a blank blue screen.
const allowedOrigins = [
  "https://fiscalstack.co.zw",
  "https://www.fiscalstack.co.zw",
  "https://payroll.fiscalstack.co.zw",
  "https://busticketing.fiscalstack.co.zw",
  "https://fiscalzone.co.zw",
  "https://www.fiscalzone.co.zw",
  "https://fiscalstack.co.ls",
  "https://www.fiscalstack.co.ls",
  "http://localhost:5000",
  "http://localhost:5001",
  "http://localhost:5002",
  "http://localhost:3000",
];

// Wildcard patterns for trusted hosting domains (Zoho widget sandbox, etc.)
const allowedOriginPatterns = [
  /^https:\/\/[a-z0-9-]+\.zappsusercontent\.com$/,  // Zoho widget CDN/sandbox
  /^https:\/\/books\.zoho\.(com|eu|in|com\.au|jp)$/,
  /^https:\/\/[a-z0-9-]+\.zohocdn\.com$/,
];

app.use(cors({
  origin: (origin, callback) => {
    if (
      process.env.NODE_ENV === "development" ||
      !origin ||
      allowedOrigins.includes(origin) ||
      allowedOriginPatterns.some((pattern) => pattern.test(origin))
    ) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true,
}));

// CRITICAL #2: Rate limiting — generous for POS operations
// Specific limiters FIRST (before global) so they take precedence
const fiscalizationLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests, please try again later" },
});
app.use("/api/invoices/fiscalize", fiscalizationLimiter);
app.use("/api/fiscal", fiscalizationLimiter);

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests, please try again later" },
});
app.use("/api", globalLimiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts, please try again later" },
});

// HIGH #5: Security headers
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));

app.use(compression());
const httpServer = createServer(app);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  express.json({
    limit: "10mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));

// API Logging Middleware - Logs all API requests to api_logs table
app.use(async (req: any, res: any, next) => {
  const startTime = Date.now();
  
  // Store original send function
  const originalSend = res.send;
  
  // Override send to log the response
  res.send = function (body: any) {
    const responseTime = Date.now() - startTime;
    
    // Try to extract companyId from various sources
    let companyId = null;
    if (req.params?.companyId) companyId = Number(req.params.companyId);
    else if (req.params?.id) companyId = Number(req.params.id);
    else if (req.company?.id) companyId = req.company.id;
    else if (req.user?.companyId) companyId = req.user.companyId;
    else if ((req as any).apiKeyCompanyId) companyId = (req as any).apiKeyCompanyId;
    
    const usedApiKey = Boolean(req.headers['x-api-key']);

    // Only log if we have a companyId, it's an API request, and it was made using an API key
    if (companyId && (req.originalUrl || req.url).startsWith('/api') && usedApiKey) {
      let responseBody = body;
      try {
        if (typeof body === 'string') {
          responseBody = JSON.parse(body);
        }
      } catch (e) {
        // Leave as string if not JSON
      }
      
      // Import storage dynamically to avoid circular dependency
      import('./storage.js').then(({ storage }) => {
        storage.createApiLog({
          companyId,
          endpoint: req.originalUrl || req.url,
          method: req.method,
          requestPayload: req.body || null,
          responsePayload: responseBody,
          statusCode: res.statusCode,
          responseTimeMs: responseTime,
          ipAddress: req.ip || req.socket?.remoteAddress || null,
          userAgent: req.get('user-agent') || null
        }).catch(err => console.error("Failed to log API request:", err));
      }).catch(err => console.error("Failed to import storage for logging:", err));
    }
    
    // Call original send
    originalSend.call(this, body);
  };
  
  next();
});

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

function summarizeResponseForLog(payload: unknown): string | undefined {
  if (payload === null || payload === undefined) return undefined;

  if (Array.isArray(payload)) {
    return JSON.stringify({ type: "array", length: payload.length });
  }

  if (typeof payload !== "object") {
    return JSON.stringify(payload);
  }

  const obj = payload as Record<string, unknown>;
  const keys = Object.keys(obj);

  const summary: Record<string, unknown> = { type: "object" };
  if (typeof obj.id !== "undefined") summary.id = obj.id;
  if (typeof obj.invoiceId !== "undefined") summary.invoiceId = obj.invoiceId;
  if (typeof obj.invoiceNumber !== "undefined") summary.invoiceNumber = obj.invoiceNumber;
  if (typeof obj.message === "string") summary.message = obj.message;
  if (typeof obj.status === "string" || typeof obj.status === "number") summary.status = obj.status;
  if (typeof obj.count === "number") summary.count = obj.count;
  if (typeof obj.total === "number") summary.total = obj.total;
  if (Array.isArray(obj.items)) summary.itemsCount = obj.items.length;
  if (Array.isArray(obj.results)) summary.resultsCount = obj.results.length;
  summary.keys = keys.slice(0, 8);
  if (keys.length > 8) summary.moreKeys = keys.length - 8;

  return JSON.stringify(summary);
}

app.use("/api", explainClientFaults);

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: unknown = undefined;
  const verboseResponseLogs = process.env.API_RESPONSE_LOGS === "1";

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse !== undefined) {
        if (verboseResponseLogs) {
          const raw = JSON.stringify(capturedJsonResponse);
          const maxLen = 600;
          logLine += ` :: ${raw.length > maxLen ? `${raw.slice(0, maxLen)}...<truncated>` : raw}`;
        } else {
          const summary = summarizeResponseForLog(capturedJsonResponse);
          if (summary) {
            logLine += ` :: ${summary}`;
          }
        }
      }

      log(logLine);
    }
  });

  next();
});

// Use an async function to initialize the app and routes
// This avoids top-level await which is not supported in the CJS build format
async function initializeApp() {
  // Setup application
  setupSwagger(app);
  await registerRoutes(httpServer, app);

  // ZIMRA statutory reference data. A Lesotho deployment carries its own tables
  // and must not have Zimbabwean bands written into its tax tables.
  const countryScope = (process.env.COUNTRY_SCOPE || "").trim().toLowerCase();
  if (countryScope !== "lesotho") {
    try {
      await seedGlobalPayrollDefaults();
    } catch (err: any) {
      log(`payroll statutory seeding failed: ${err.message}`);
    }
  }

  if(countryScope!=="lesotho" && process.env.NODE_ENV==="production"){
    const {checkScheduledPayroll}=await import("./api/v1/payroll.js");
    let busy=false;
    const tick=async()=>{
      if(busy)return;
      busy=true;
      try{await checkScheduledPayroll()}catch{log("Payroll automation check failed")}finally{busy=false}
    };
    setInterval(tick,15*60*1000).unref();
    setTimeout(tick,30000).unref();
  }
  app.route("/api/user").get((req: any, res: Response) => {
    if (!req.isAuthenticated()) return res.json({ user: null });
    const { password: _password, pin: _pin, ...safeUser } = req.user;
    res.json({ user: safeUser });
  });

  // ── App installer downloads ────────────────────────────────────────────────
  // Binaries live in ./downloads (outside dist/) so a rebuild never deletes
  // them. These stable links can be printed on packaging, QR codes and
  // marketing material without changing when a new build ships.
  const downloadsDir = path.resolve(process.cwd(), "downloads");
  if (fs.existsSync(downloadsDir)) {
    app.use(
      "/downloads",
      express.static(downloadsDir, {
        maxAge: "1h",
        setHeaders: (res) => {
          res.setHeader("Cache-Control", "public, max-age=3600");
        },
      }),
    );
  }
  app.get("/download/android", (_req: Request, res: Response) => {
    res.redirect(302, "/downloads/fieldpos-android.apk");
  });
  app.get("/download/windows", (_req: Request, res: Response) => {
    res.redirect(302, "/downloads/fiscalstack-pos-windows.exe");
  });
  // If a build has not been uploaded yet, answer with a real 404 instead of
  // letting the SPA catch-all return index.html (which would "download" a page).
  for (const installer of ["fieldpos-android.apk", "fiscalstack-pos-windows.exe"]) {
    app.get(`/downloads/${installer}`, (_req: Request, res: Response) => {
      res
        .status(404)
        .type("text/plain")
        .send("This installer has not been published yet.");
    });
  }

  // Anything under /api that no route answered. Without this the web page itself was sent
  // back with "200 OK", and screens failed on it with no useful message.
  app.use("/api", (req: Request, res: Response) => {
    res.status(404).json({ message: `No such endpoint: ${req.method} ${req.baseUrl}${req.path}` });
  });

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    if (err instanceof URIError) {
      return res.status(400).json({ message: "Invalid request URL" });
    }
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    console.error("[HTTP] Unhandled request error:", err);
    res.status(status).json({ message });
  });

  // Setup static files
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite.js");
    await setupVite(httpServer, app);
  }

  // Start server if not on Vercel or in development
  if (!process.env.VERCEL || process.env.NODE_ENV === "development") {
    const port = parseInt(process.env.PORT || "5000", 10);
    httpServer.listen(port, "0.0.0.0", () => {
      log(`serving on port ${port}`);
    });
  }

  // Development should be responsive and quiet. These database polling loops
  // are for the deployed service; opt in locally only when testing them.
  const runBackgroundWorkers =
    process.env.NODE_ENV !== "development" || process.env.ENABLE_BACKGROUND_WORKERS === "true";
  if (runBackgroundWorkers) {
    startFiscalDayClosingWorker();
    startFiscalizationWorker();
    initializeScheduler();
    startPlatformCustomerWorker();
  } else {
    log("background fiscal workers are disabled in development");
  }

}

// Export for Vercel
export { app, httpServer };
export default app;

// Start initialization if not imported as a module (e.g. by Vercel)
// or always initialize routes if we're on Vercel (since it's a serverless entry point)
if (process.env.VERCEL || process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js') || process.argv[1]?.endsWith('index.cjs')) {
  initializeApp().catch((err) => {
    console.error("Failed to initialize app:", err);
    process.exit(1);
  });
}
