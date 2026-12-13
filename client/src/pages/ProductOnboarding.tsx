import { useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import { useCreateCompany } from "@/hooks/use-companies";
import { isHrOnly, productName, productHomePath } from "@/lib/product-scope";
import { normalizeBusSettings } from "@shared/bus-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ProductOnboarding() {
  const create = useCreateCompany();
  const [, navigate] = useLocation();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) || "").trim();
    setError("");
    try {
      const company = await create.mutateAsync({
        name: value("name"), address: value("address"), city: value("city"),
        phone: value("phone"), email: value("email"), country: "Zimbabwe",
        currency: value("currency"),
        ...(isHrOnly ? { nssaEmployerNumber: value("nssaEmployerNumber") || null } : {
          appMode: "bus_ticketing", busSettings: { ...normalizeBusSettings(null), enabled: true },
        }),
      });
      localStorage.setItem("selectedCompanyId", String(company.id));
      navigate(productHomePath);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create your workspace. Please try again."); }
  }
  return <main className="min-h-screen bg-background px-5 py-12"><div className="mx-auto max-w-3xl">
    <a href="/" className="font-bold text-primary">{productName}</a>
    <div className="product-dashboard-hero my-8">
      <p className="text-sm font-semibold uppercase tracking-widest">Set up your workspace</p>
      <h1 className="mt-3 text-3xl font-bold">{isHrOnly ? "Your people. Your payroll." : "Your fleet. Your next departure."}</h1>
      <p className="mt-3">{isHrOnly ? "Add your employer details to get started with employees, pay runs, leave and statutory reports." : "Add your bus operator details to get started with vehicles, routes, conductors and ticket sales."}</p>
    </div>
    <form onSubmit={submit} className="rounded-2xl border bg-card p-6 shadow-sm">
      <fieldset disabled={create.isPending} className="grid gap-5 sm:grid-cols-2">
        <label className="sm:col-span-2">{isHrOnly ? "Employer / organisation name" : "Bus operator name"}<Input name="name" required maxLength={200}/></label>
        <label>{isHrOnly ? "Payroll contact email" : "Operations contact email"}<Input name="email" type="email" required/></label>
        <label>Contact phone<Input name="phone" type="tel" required/></label>
        <label className="sm:col-span-2">{isHrOnly ? "Employer address" : "Head office / depot address"}<Input name="address" required/></label>
        <label>City<Input name="city" required/></label>
        <label>{isHrOnly ? "Payroll currency" : "Reporting currency"}<select name="currency" className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="USD">USD — US Dollar</option><option value="ZWG">ZWG — Zimbabwe Gold</option><option value="ZAR">ZAR — South African Rand</option></select></label>
        {isHrOnly && <label className="sm:col-span-2">NSSA employer number (optional)<Input name="nssaEmployerNumber"/><span className="text-sm text-muted-foreground">You can complete statutory and pay settings before your first payroll run.</span></label>}
        {error && <p role="alert" className="text-destructive sm:col-span-2">{error}</p>}
        <Button type="submit" className="sm:col-span-2">{create.isPending ? "Creating workspace…" : isHrOnly ? "Create payroll workspace" : "Create bus ticketing workspace"}</Button>
      </fieldset>
    </form>
    <p className="mt-5 text-sm text-muted-foreground">{isHrOnly ? "Next: add employees, configure pay items, then prepare your first payroll." : "Next: add vehicles and routes, invite conductors, then schedule your first trip."}</p>
  </div></main>;
}
