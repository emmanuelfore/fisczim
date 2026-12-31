import { storage } from "./storage.js";
import { isNonOperational } from "../shared/client-status.js";
import { type RecurringInvoice, type InsertJobLog } from "../shared/schema.js";
import { addDays, addWeeks, addMonths, addYears } from "date-fns";
import { ZimraDevice } from "./zimra.js";
import { getZimraLogger } from "./lib/fiscalization.js";
import { isNotVatRegistered } from "./lib/vat-status.js";
import {
  STATUTORY_REVIEW_CRON,
  STATUTORY_REVIEW_TIME_ZONE,
} from "../shared/statutory/review-schedule.js";

// In-memory scheduler status: lets the API surface schedules and outcomes
export interface JobSchedulerEntry {
  name: string;
  description: string;
  schedule: string;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunStatus: 'running' | 'completed' | 'failed' | null;
  lastRunDurationMs: number | null;
  lastRunSummary: any | null;
}

const schedulerEntries: JobSchedulerEntry[] = [
  {
    name: 'fiscal_day_closure',
    description: 'Closes open ZIMRA fiscal days for all companies at Zimbabwe midnight (00:05 CAT).',
    schedule: 'Daily at 00:05 CAT (22:05 UTC)',
    nextRunAt: null,
    lastRunAt: null,
    lastRunStatus: null,
    lastRunDurationMs: null,
    lastRunSummary: null
  },
  {
    name: 'recurring_invoices',
    description: 'Generates invoices from due recurring invoice templates.',
    schedule: 'Every hour',
    nextRunAt: null,
    lastRunAt: null,
    lastRunStatus: null,
    lastRunDurationMs: null,
    lastRunSummary: null
  },
  {
    name: 'statutory_rate_review_reminder',
    description: 'Records the quarterly ZIMRA/NSSA/ZIMDEF/APWCS statutory rate review reminder.',
    schedule: `${STATUTORY_REVIEW_CRON} (${STATUTORY_REVIEW_TIME_ZONE}), from 1 Jan 2027`,
    nextRunAt: null,
    lastRunAt: null,
    lastRunStatus: null,
    lastRunDurationMs: null,
    lastRunSummary: null
  }
];

export function getJobsStatus(): JobSchedulerEntry[] {
  return schedulerEntries.map((e) => ({ ...e }));
}

function summarizeResult(jobName: string, result: any): any {
  if (jobName === 'fiscal_day_closure' && result && Array.isArray(result.companies)) {
    return {
      totalCompanies: result.totalCompanies,
      successfulClosures: result.successfulClosures,
      failedClosures: result.failedClosures,
      alreadyClosed: result.alreadyClosed,
      closeFailed: result.closeFailed,
      failedCompanies: result.companies
        .filter((c: any) => c.status === 'close_failed' || c.status === 'error')
        .map((c: any) => ({
          companyId: c.companyId,
          companyName: c.companyName,
          status: c.status,
          fiscalDayNo: c.fiscalDayNo,
          error: c.error
        }))
    };
  }
  return result;
}

// Helper function to log job execution
async function logJobExecution(jobName: string, companyId: number | null, jobFn: () => Promise<any>, metadata?: any) {
  const startTime = new Date();
  const schedulerEntry = schedulerEntries.find((e) => e.name === jobName);
  if (schedulerEntry) schedulerEntry.lastRunStatus = 'running';

  const jobLog = await storage.createJobLog({
    jobName,
    status: 'started',
    companyId: companyId || undefined,
    metadata
  });

  try {
    const result = await jobFn();
    const completedAt = new Date();
    const duration = completedAt.getTime() - startTime.getTime();

    if (schedulerEntry) {
      schedulerEntry.lastRunAt = completedAt.toISOString();
      schedulerEntry.lastRunStatus = 'completed';
      schedulerEntry.lastRunDurationMs = duration;
      schedulerEntry.lastRunSummary = summarizeResult(jobName, result);
    }

    await storage.updateJobLog(jobLog.id, {
      status: 'completed',
      completedAt,
      duration,
      resultData: result
    });

    return result;
  } catch (error: any) {
    const completedAt = new Date();
    const duration = completedAt.getTime() - startTime.getTime();

    if (schedulerEntry) {
      schedulerEntry.lastRunAt = completedAt.toISOString();
      schedulerEntry.lastRunStatus = 'failed';
      schedulerEntry.lastRunDurationMs = duration;
      schedulerEntry.lastRunSummary = { error: error.message };
    }

    await storage.updateJobLog(jobLog.id, {
      status: 'failed',
      completedAt,
      duration,
      errorData: {
        message: error.message,
        stack: error.stack,
        name: error.name
      }
    });

    throw error;
  }
}

export async function processRecurringInvoices() {
    return logJobExecution('recurring_invoices', null, async () => {
        console.log("[Job] Checking for due recurring invoices...");
        const dueInvoices = await storage.getDueRecurringInvoices();
        console.log(`[Job] Found ${dueInvoices.length} due invoices.`);

        const results = [];
        for (const template of dueInvoices) {
            const result = await generateInvoiceFromTemplate(template);
            results.push(result);
        }

        return {
            invoicesProcessed: results.length,
            templates: dueInvoices.map(t => ({ id: t.id, name: t.description }))
        };
    });
}

async function generateInvoiceFromTemplate(template: RecurringInvoice) {
    console.log(`[Job] Generating invoice for template ID: ${template.id}`);

    try {
        const nextRunDate = calculateNextRunDate(template.nextRunDate, template.frequency);

        // The template keeps the rates of the day it was made; the company may not charge VAT today.
        const chargesVat = !isNotVatRegistered(await storage.getCompany(template.companyId));

        // Create the invoice
        const invoiceData = {
            companyId: template.companyId,
            customerId: template.customerId,
            issueDate: new Date(),
            dueDate: addDays(new Date(), 14), // Default 14 day due date
            currency: template.currency,
            exchangeRate: "1.00", // Default
            taxInclusive: template.taxInclusive,
            subtotal: "0", // Will be recalculated by storage/backend logic if it had items
            taxAmount: "0",
            total: "0",
            status: "draft",
            notes: `Automatically generated from recurring schedule. ${template.description || ""}`,
            transactionType: "FiscalInvoice",
            items: (template.items as any[]).map(item => ({
                productId: item.productId,
                description: item.description,
                quantity: item.quantity.toString(),
                unitPrice: item.unitPrice.toString(),
                taxRate: chargesVat ? item.taxRate.toString() : "0.00",
                lineTotal: (Number(item.quantity) * Number(item.unitPrice)).toString()
            }))
        };

        // Calculate totals for the new invoice
        let subtotalValue = 0;
        let taxValue = 0;
        invoiceData.items.forEach(item => {
            const lineTotal = Number(item.lineTotal);
            if (template.taxInclusive) {
                const tax = lineTotal - (lineTotal / (1 + (Number(item.taxRate) / 100)));
                subtotalValue += (lineTotal - tax);
                taxValue += tax;
            } else {
                subtotalValue += lineTotal;
                taxValue += (lineTotal * (Number(item.taxRate) / 100));
            }
        });

        invoiceData.subtotal = subtotalValue.toFixed(2);
        invoiceData.taxAmount = taxValue.toFixed(2);
        invoiceData.total = (subtotalValue + taxValue).toFixed(2);

        // Advance nextRunDate before inserting only after validating template; guard against duplicate runs
        const generated = await storage.createInvoice(invoiceData as any);

        // Update template run dates
        await storage.updateRecurringInvoice(template.id, {
            lastRunDate: new Date(),
            nextRunDate: nextRunDate
        });

        console.log(`[Job] Successfully generated invoice for template ${template.id}. Next run: ${nextRunDate}`);
        return { templateId: template.id, invoiceId: generated.id, status: 'generated' as const, nextRunDate: nextRunDate.toISOString() };
    } catch (error) {
        console.error(`[Job] Failed to generate invoice for template ${template.id}:`, error);
        return { templateId: template.id, status: 'failed' as const, error: (error as Error).message };
    }
}

function calculateNextRunDate(currentDate: Date, frequency: string): Date {
    switch (frequency.toLowerCase()) {
        case "weekly":
            return addWeeks(currentDate, 1);
        case "monthly":
            return addMonths(currentDate, 1);
        case "quarterly":
            return addMonths(currentDate, 3);
        case "yearly":
            return addYears(currentDate, 1);
        default:
            return addMonths(currentDate, 1);
    }
}

// Start the worker on an interval (e.g., every hour)
export function startRecurringInvoiceWorker() {
    console.log("[Job] Starting Recurring Invoice Worker...");
    // Initial run
    processRecurringInvoices().catch(err => console.error('[Job] Recurring invoices initial run failed:', err));
    const recurringEntry = schedulerEntries.find((e) => e.name === 'recurring_invoices');
    if (recurringEntry) recurringEntry.nextRunAt = new Date(Date.now() + 1000 * 60 * 60).toISOString();

    // Run every hour
    setInterval(() => {
        processRecurringInvoices().catch(err => console.error('[Job] Recurring invoices run failed:', err));
        if (recurringEntry) recurringEntry.nextRunAt = new Date(Date.now() + 1000 * 60 * 60).toISOString();
    }, 1000 * 60 * 60);
}

/**
 * Midnight Job: Close Fiscal Days for all active companies
 */
export async function closeAllFiscalDays() {
    return logJobExecution('fiscal_day_closure', null, async () => {
        console.log("[Job] Starting midnight fiscal day closure sweep...");
        
        const allCompanies = await storage.getAllCompanies();
        const zimraCompanies = allCompanies.filter(c => {
            const provider = String((c as any).fiscalProvider || 'ZIMRA').toUpperCase();
            if (provider !== 'ZIMRA') return false;
            if (String((c as any).country || '').trim().toLowerCase() === 'lesotho') return false;
            if (/^archived\s+/i.test(String(c.name || '').trim())) return false;
            if (isNonOperational(c)) return false;
            return Boolean(String(c.fdmsDeviceId || '').trim() && c.zimraPrivateKey && c.zimraCertificate);
        });
        
        console.log(`[Job] Found ${zimraCompanies.length} companies with ZIMRA integration.`);
        
        const results = {
            totalCompanies: zimraCompanies.length,
            successfulClosures: 0,
            failedClosures: 0,
            alreadyClosed: 0,
            closeFailed: 0,
            companies: [] as any[]
        };
        
        for (const company of zimraCompanies) {
            const companyResult = {
                companyId: company.id,
                companyName: company.name,
                status: 'unknown',
                fiscalDayNo: null as number | null,
                error: null as string | null
            };
            
            try {
                // Initialize Device
                const device = new ZimraDevice({
                    deviceId: company.fdmsDeviceId!,
                    deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
                    activationKey: company.fdmsApiKey || "",
                    privateKey: company.zimraPrivateKey!,
                    certificate: company.zimraCertificate!,
                    baseUrl: company.zimraEnvironment === 'production' ? 'https://fdmsapi.zimra.co.zw' : 'https://fdmsapitest.zimra.co.zw'
                }, getZimraLogger(company.id));

                // 1. Check Status
                console.log(`[Job] Checking ZIMRA status for ${company.name}...`);
                const status = await device.getStatus();
                companyResult.fiscalDayNo = status.lastFiscalDayNo || null;
                
                // A refused closure is tried again: what blocked it may have been put right since.
                if (status.fiscalDayStatus === 'FiscalDayOpened' || status.fiscalDayStatus === 'FiscalDayCloseFailed') {
                    const fiscalDayNo = status.lastFiscalDayNo!;
                    const syncedMaxCounter = (await storage.getInvoicesByFiscalDay(company.id, fiscalDayNo))
                        .reduce((max, inv) => inv.syncedWithFdms ? Math.max(max, inv.receiptCounter || 0) : max, 0);
                    const lastCounter = typeof status.lastReceiptCounter === 'number' && status.lastReceiptCounter >= 0
                        ? Math.max(status.lastReceiptCounter, syncedMaxCounter)
                        : (syncedMaxCounter || company.dailyReceiptCount || 0);
                    
                    // 2. Calculate Counters
                    const counters = await storage.calculateFiscalCounters(company.id, fiscalDayNo);
                    
                    // 3. Format Date for ZIMRA
                    const formatHarareDateOnly = (date: Date) => {
                        const parts = new Intl.DateTimeFormat('en-GB', {
                            timeZone: 'Africa/Harare',
                            year: 'numeric', month: '2-digit', day: '2-digit'
                        }).formatToParts(date);
                        const p = (t: string) => parts.find(x => x.type === t)?.value;
                        return `${p('year')}-${p('month')}-${p('day')}`;
                    };
                    let fiscalDayDate = formatHarareDateOnly(new Date());
                    if (company.fiscalDayOpenedAt) {
                        fiscalDayDate = formatHarareDateOnly(new Date(company.fiscalDayOpenedAt));
                    }

                    console.log(`[Job] Closing Fiscal Day ${fiscalDayNo} for ${company.name} at ${fiscalDayDate}`);
                    
                    let lastError = null;
                    for (let attempt = 1; attempt <= 3; attempt++) {
                        try {
                            await device.closeDay(
                                fiscalDayNo,
                                fiscalDayDate,
                                lastCounter,
                                counters
                            );
                            lastError = null;
                            break;
                        } catch (err) {
                            lastError = err;
                            if (attempt < 3) await new Promise(r => setTimeout(r, 2000));
                        }
                    }

                    if (lastError) {
                        await storage.updateCompany(company.id, {
                            fiscalDayOpen: true,
                            lastFiscalDayStatus: 'FiscalDayCloseFailed'
                        });
                        console.warn(`[Job] Close day attempts failed for ${company.name}; daily receipt counters preserved.`);
                        companyResult.status = 'close_failed';
                        companyResult.error = (lastError as Error).message;
                        results.closeFailed++;
                        continue;
                    }

                    // 4. Verify closure asynchronously (with timeout to prevent hanging)
                    console.log(`[Job] Verifying closure status for ${company.name}...`);
                    await new Promise(r => setTimeout(r, 4000));
                    const verifyTimeout = (ms: number) => new Promise<never>((_, reject) =>
                        setTimeout(() => reject(new Error("ZIMRA verification timed out")), ms)
                    );
                    let verifyStatus: any;
                    try {
                        // ZIMRA answers later whether it accepts the closure. Until then nothing is certain.
                        for (let check = 0; check < 6; check++) {
                            if (check > 0) await new Promise(r => setTimeout(r, 4000));
                            verifyStatus = await Promise.race([
                                device.getStatus(),
                                verifyTimeout(15000)
                            ]);
                            if (['FiscalDayClosed', 'FiscalDayCloseFailed'].includes(verifyStatus.fiscalDayStatus)) break;
                        }
                    } catch (verifyErr) {
                        console.warn(`[Job] Verification timed out for ${company.name}; treating as failed.`);
                        await storage.updateCompany(company.id, {
                            fiscalDayOpen: true,
                            lastFiscalDayStatus: 'FiscalDayCloseFailed'
                        });
                        companyResult.status = 'close_failed';
                        companyResult.error = (verifyErr as Error).message;
                        results.closeFailed++;
                        continue;
                    }

                    if (verifyStatus.fiscalDayStatus === 'FiscalDayCloseFailed') {
                        await storage.updateCompany(company.id, {
                            fiscalDayOpen: true,
                            lastFiscalDayStatus: 'FiscalDayCloseFailed'
                        });
                        console.warn(`[Job] Close day failed verification for ${company.name}; daily receipt counters preserved.`);
                        companyResult.status = 'close_failed';
                        results.closeFailed++;
                    } else if (verifyStatus.fiscalDayStatus !== 'FiscalDayClosed') {
                        await storage.updateCompany(company.id, { fiscalDayOpen: true, lastFiscalDayStatus: verifyStatus.fiscalDayStatus });
                        companyResult.status = 'close_in_progress';
                    } else {
                        await storage.updateCompany(company.id, {
                            fiscalDayOpen: false,
                            lastFiscalDayStatus: 'FiscalDayClosed',
                            dailyReceiptCount: 0 // Explicitly reset on success
                        });
                        console.log(`[Job] Successfully closed day for ${company.name}`);
                        companyResult.status = 'success';
                        results.successfulClosures++;
                    }
                } else {
                    console.log(`[Job] Day for ${company.name} is ${status.fiscalDayStatus}.`);
                    const normalizedStatus = String(status.fiscalDayStatus || '').toLowerCase();
                    // Only FiscalDayClosed means the day is actually closed on ZIMRA.
                    // FiscalDayCloseFailed, FiscalDayCloseInitiated, and FiscalDayOpened
                    // MUST keep fiscalDayOpen = true so OpenDay is not called prematurely (422 FISC01).
                    const stillOpen =
                        normalizedStatus === 'fiscaldayclosefailed' ||
                        normalizedStatus === 'fiscaldaycloseinitiated' ||
                        normalizedStatus === 'fiscaldayopened';
                    const needsCounterReset = normalizedStatus === 'fiscaldayclosed' && (company.dailyReceiptCount || 0) !== 0;
                    if (company.fiscalDayOpen !== stillOpen || company.lastFiscalDayStatus !== status.fiscalDayStatus || needsCounterReset) {
                        await storage.updateCompany(company.id, {
                            fiscalDayOpen: stillOpen,
                            lastFiscalDayStatus: status.fiscalDayStatus,
                            ...(needsCounterReset ? { dailyReceiptCount: 0 } : {})
                        });
                    }
                    if (normalizedStatus === 'fiscaldayclosefailed') {
                        companyResult.status = 'close_failed';
                        results.closeFailed++;
                    } else if (normalizedStatus === 'fiscaldaycloseinitiated') {
                        companyResult.status = 'close_in_progress';
                    } else {
                        companyResult.status = 'already_closed';
                        results.alreadyClosed++;
                    }
                }
            } catch (err) {
                console.error(`[Job] Failed to process ${company.name}:`, err);
                companyResult.status = 'error';
                companyResult.error = (err as Error).message;
                results.failedClosures++;
            }
            
            results.companies.push(companyResult);
        }
        
        console.log("[Job] Fiscal day closure sweep completed.");
        return results;
    });
}

export function startFiscalDayClosingWorker() {
    console.log("[Job] Starting Fiscal Day Closing Worker (Targeting Zimbabwe Midnight CAT/UTC+2)");
    
    const scheduleNext = () => {
        const now = new Date();
        
        // Calculate milliseconds to next CAT midnight (UTC 22:00)
        // Note: Zimbabwe is CAT which is UTC+2, no DST.
        const target = new Date(now);
        target.setUTCHours(22, 5, 0, 0); // 22:05 UTC is 00:05 CAT (5 min past midnight for safety)
        
        // If we already passed 22:05 UTC today, target 22:05 UTC tomorrow
        if (target.getTime() <= now.getTime()) {
            target.setUTCDate(target.getUTCDate() + 1);
        }
        
        const delay = target.getTime() - now.getTime();
        
        // Log scheduling info
        const hours = Math.floor(delay / (1000 * 60 * 60));
        const mins = Math.floor((delay % (1000 * 60 * 60)) / (1000 * 60));
        console.log(`[Job] Next Zimbabwe midnight closure scheduled in ${hours}h ${mins}m (Target: ${target.toISOString()})`);
        const closureEntry = schedulerEntries.find((e) => e.name === 'fiscal_day_closure');
        if (closureEntry) closureEntry.nextRunAt = target.toISOString();

        setTimeout(async () => {
            try {
                await closeAllFiscalDays();
            } catch (err) {
                console.error("[Job] Error in scheduled fiscal closure:", err);
            } finally {
                scheduleNext();
            }
        }, delay);
    };

    scheduleNext();
}
