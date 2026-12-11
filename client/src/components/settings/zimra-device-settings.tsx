import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Server,
  RefreshCw,
  Activity,
  Wifi,
  WifiOff,
  Loader2,
  Zap,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Download,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { DayManagementControls } from "@/components/zimra/day-management-controls";
import { getZimraErrorMessage } from "@/lib/zimra-errors";
import { useBranchContext } from "@/lib/branch-context";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import { api } from "@shared/routes";

interface ZimraDeviceSettingsProps {
  company: any;
}

function cleanDeviceId(value: unknown) {
  const text = String(value || "").trim();
  return text && !text.includes("@") ? text : "";
}

export function ZimraDeviceSettings({ company }: ZimraDeviceSettingsProps) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { selectedBranch } = useBranchContext();
  const fa = useFiscalAuthority();
  const activeDeviceId =
    cleanDeviceId(selectedBranch?.fdmsDeviceId) ||
    cleanDeviceId(company.fdmsDeviceId);
  const activeActivationKey =
    selectedBranch?.fdmsApiKey || company.fdmsApiKey || "";
  const activeSerialNo =
    selectedBranch?.fdmsDeviceSerialNo || company.fdmsDeviceSerialNo || "";
  const [deviceId, setDeviceId] = useState(activeDeviceId);
  const [activationKey, setActivationKey] = useState(activeActivationKey);
  const [deviceSerialNo, setDeviceSerialNo] = useState(activeSerialNo);
  const [verificationResult, setVerificationResult] = useState<any>(null);
  const [connectivityResult, setConnectivityResult] = useState<any>(null);
  const [showConnectivityDialog, setShowConnectivityDialog] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const isRegistered =
    !!activeDeviceId &&
    !!(selectedBranch?.zimraCertificate || company.zimraCertificate);

  useEffect(() => {
    if (!isEditing) {
      setDeviceId(activeDeviceId);
      setActivationKey(activeActivationKey);
      setDeviceSerialNo(activeSerialNo);
    }
  }, [activeDeviceId, activeActivationKey, activeSerialNo, isEditing]);

  // Verify Taxpayer
  const verifyTaxpayerMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch(
        `/api/companies/${company.id}/zimra/verify-taxpayer`,
        {
          method: "POST",
          body: JSON.stringify({ deviceId, activationKey, deviceSerialNo }),
        },
      );
      if (!res.ok) throw await res.json();
      return await res.json();
    },
    onSuccess: (data) => {
      setVerificationResult(data);
      toast({
        title: "Taxpayer Verified",
        description: `Name: ${data.taxPayerName}, TIN: ${data.taxPayerTIN}`,
      });
    },
    onError: (err: any) => {
      const zimraErr = getZimraErrorMessage(err.zimraErrorCode);
      toast({
        title: zimraErr.title,
        description: err.message || zimraErr.message,
        variant: "destructive",
      });
    },
  });

  const registerDeviceMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch(
        `/api/companies/${company.id}/zimra/register`,
        {
          method: "POST",
          body: JSON.stringify({ deviceId, activationKey, deviceSerialNo }),
        },
      );
      if (!res.ok) throw await res.json();
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
      setIsEditing(false);
      toast({
        title: "Device Registered Successfully!",
        className: "bg-green-100 text-green-900",
      });
    },
    onError: (err: any) => {
      const zimraErr = getZimraErrorMessage(err.zimraErrorCode);
      toast({
        title: zimraErr.title,
        description: err.message || zimraErr.message,
        variant: "destructive",
      });
    },
  });

  const syncConfigMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch(
        `/api/companies/${company.id}/zimra/config/sync`,
        { method: "POST" },
      );
      if (!res.ok) throw await res.json();
      return await res.json();
    },
    onSuccess: (data) => {
      toast({
        title: "Configuration Synced",
        description: `Updated ${data.taxLevels.length} tax levels.`,
        className: "bg-green-100 text-green-900",
      });
    },
    onError: (err: any) => {
      const zimraErr = getZimraErrorMessage(err.zimraErrorCode);
      toast({
        title: zimraErr.title,
        description: err.message || zimraErr.message,
        variant: "destructive",
      });
    },
  });

  const switchEnvironmentMutation = useMutation({
    mutationFn: async (env: string) => {
      const res = await apiFetch(
        `/api/companies/${company.id}/zimra/environment`,
        {
          method: "POST",
          body: JSON.stringify({ environment: env }),
        },
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to switch environment");
      }
      return await res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
      const env = data.currentEnvironment || "unknown";
      toast({
        title: "Environment Switched",
        description: `Now using ${fa.authorityShortName} ${env.toUpperCase()} endpoint.`,
        className:
          env === "production"
            ? "bg-red-600 text-white"
            : "bg-blue-600 text-white",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Switch Failed",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const testConnectivityMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch(
        `/api/companies/${company.id}/zimra/connectivity-test`,
        { method: "POST" },
      );
      if (!res.ok) throw new Error("Connectivity test failed to execute");
      return await res.json();
    },
    onSuccess: (data) => {
      setConnectivityResult(data);
      if (data.overallStatus === "Online") {
        toast({
          title: "Device Online",
          description: `Connection to ${fa.authorityShortName} is healthy.`,
          className: "bg-green-100 text-green-900",
        });
      } else {
        toast({
          title: "Connection Issues",
          description: "Status: " + data.overallStatus,
          variant: "destructive",
        });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
    },
    onError: (err: Error) => {
      toast({
        title: "Test Failed",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const createSampleDocumentsMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch(
        `/api/companies/${company.id}/zimra/sample-documents`,
        { method: "POST" },
      );
      if (!res.ok) throw await res.json();
      return await res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({
        predicate: (query) => String(query.queryKey[0]).includes("/invoices"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
      toast({
        title: "Sample Documents Created",
        description:
          data.message || `${fa.authorityShortName} approval samples are ready in invoices.`,
        className: "bg-green-100 text-green-900",
      });
    },
    onError: (err: any) => {
      toast({
        title: "Sample Creation Failed",
        description:
          err.message || `Could not create ${fa.authorityShortName} approval sample documents.`,
        variant: "destructive",
      });
    },
  });

  const downloadSampleScriptMutation = useMutation({
    mutationFn: async () => {
      const { downloadZimraApplication } = await import("@/lib/zimra-application-download");
      return downloadZimraApplication(company.id);
    },
    onSuccess: ({ blob, filename }) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast({
        title: "Script Download Ready",
        description: "The production application includes your company details and embedded fiscal document PDFs.",
        className: "bg-green-100 text-green-900",
      });
    },
    onError: (err: any) => {
      toast({
        title: "Script Download Failed",
        description:
          err.message || `Could not create the ${fa.authorityShortName} script workbook.`,
        variant: "destructive",
      });
    },
  });

  const { data: subscriptions = [] } = useQuery({
    queryKey: [`/api/companies/${company.id}/subscriptions`],
    queryFn: async () => {
      const res = await apiFetch(`/api/companies/${company.id}/subscriptions`);
      if (!res.ok) throw new Error("Failed to fetch subscriptions");
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    },
  });

  const isOnline = testConnectivityMutation.data?.overallStatus === "Online";
  const isPinging = testConnectivityMutation.isPending;
  const hasConnectivityResult = !!testConnectivityMutation.data || testConnectivityMutation.isError;
  const hasActiveSub =
    (Array.isArray(subscriptions) ? subscriptions : []).some(
      (s: any) => s.status === "paid" && new Date(s.endDate) > new Date(),
    ) || company.subscriptionStatus === "active";

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {fa.authorityShortName} Fiscal Device
          </h2>
          <p className=" text-muted-foreground">
            Manage your connection to the {fa.authorityShortName} fiscal gateway
          </p>
        </div>
        <div className="grid w-full shrink-0 grid-cols-2 gap-1 rounded-xl border border-slate-200/50 bg-slate-100 p-1 shadow-inner sm:w-auto">
          <Button
            variant={company.zimraEnvironment === "test" ? "default" : "ghost"}
            size="sm"
            className="h-11 rounded-lg px-2 text-xs font-bold sm:px-4"
            onClick={() => switchEnvironmentMutation.mutate("test")}
            disabled={
              switchEnvironmentMutation.isPending ||
              company.zimraEnvironment === "test"
            }
          >
            TEST
          </Button>
          <Button
            variant={
              company.zimraEnvironment === "production"
                ? "destructive"
                : "ghost"
            }
            size="sm"
            className={`h-11 rounded-lg px-2 text-xs font-bold sm:px-4 ${company.zimraEnvironment === "production" ? "bg-red-600 hover:bg-red-700 active:scale-95" : ""}`}
            onClick={() => {
              if (!hasActiveSub) {
                toast({
                  title: "Subscription Required",
                  description:
                    "An active subscription is required for Production mode.",
                  variant: "destructive",
                });
                return;
              }
              if (
                confirm(
                  "⚠️ CAUTION: Real fiscal data will be submitted in PRODUCTION. Proceed?",
                )
              ) {
                switchEnvironmentMutation.mutate("production");
              }
            }}
            disabled={
              switchEnvironmentMutation.isPending ||
              company.zimraEnvironment === "production"
            }
          >
            PRODUCTION
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4 bg-slate-50 border border-slate-100 rounded-2xl shadow-sm">
        <div className="flex items-center gap-3">
          <div
            className={`p-2.5 rounded-xl ${company.subscriptionStatus === "active" ? "bg-green-100" : "bg-slate-100"}`}
          >
            <Zap
              className={`w-5 h-5 ${company.subscriptionStatus === "active" ? "text-green-600" : "text-slate-400"}`}
            />
          </div>
          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Device License
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              {company.subscriptionStatus === "active" ? (
                <Badge
                  variant="outline"
                  className="bg-green-50 text-green-700 border-green-200 font-bold px-2 py-0 h-5"
                >
                  <ShieldCheck className="w-3 h-3 mr-1" /> ACTIVE
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="bg-slate-100 text-slate-500 border-slate-200 font-bold px-2 py-0 h-5"
                >
                  INACTIVE
                </Badge>
              )}
              {company.subscriptionEndDate && (
                <span className="text-[10px] text-slate-400 font-bold uppercase">
                  Ends:{" "}
                  {new Date(company.subscriptionEndDate).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-11 w-full px-4 rounded-xl font-bold text-xs sm:w-auto"
          onClick={() => setLocation("/subscription")}
        >
          Upgrade License
        </Button>
      </div>

      <Card className="card-depth border-none overflow-hidden">
        <CardHeader className="bg-slate-50/50 border-b border-slate-100/50 p-4 sm:p-6">
          <CardTitle className="text-lg flex items-center">
            <Server className="w-5 h-5 mr-2 text-indigo-600" />
            Registration Details
          </CardTitle>
          <CardDescription>
            Device ID and Keys provided by {fa.authorityShortName}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 p-4 sm:p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            <div className="space-y-2">
              <Label htmlFor="zimra-device-id" className="text-slate-700 font-bold text-xs uppercase tracking-wider">
                Device ID
              </Label>
              <Input
                value={deviceId}
                id="zimra-device-id"
                inputMode="numeric"
                name="zimra-device-id"
                autoComplete="off"
                onChange={(e) => setDeviceId(cleanDeviceId(e.target.value))}
                onInput={(e) => {
                  const value = cleanDeviceId(
                    (e.currentTarget as HTMLInputElement).value,
                  );
                  if (value !== (e.currentTarget as HTMLInputElement).value) {
                    (e.currentTarget as HTMLInputElement).value = value;
                    setDeviceId(value);
                  }
                }}
                placeholder="Device ID"
                disabled={isRegistered && !isEditing}
                className="bg-white"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="zimra-activation-key" className="text-slate-700 font-bold text-xs uppercase tracking-wider">
                Activation Key
              </Label>
              <Input
                value={activationKey}
                id="zimra-activation-key"
                autoCapitalize="none"
                spellCheck={false}
                name="zimra-activation-key"
                autoComplete="off"
                onChange={(e) => setActivationKey(e.target.value)}
                type="text"
                placeholder="Activation Key"
                disabled={isRegistered && !isEditing}
                className="bg-white"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="zimra-device-serial-number" className="text-slate-700 font-bold text-xs uppercase tracking-wider">
                Device Serial Number (SN)
              </Label>
              <Input
                value={deviceSerialNo}
                id="zimra-device-serial-number"
                autoCapitalize="none"
                spellCheck={false}
                name="zimra-device-serial-number"
                autoComplete="off"
                onChange={(e) => setDeviceSerialNo(e.target.value)}
                placeholder="Device serial number"
                disabled={isRegistered && !isEditing}
                className="bg-white"
              />
            </div>
          </div>

          {!isRegistered || isEditing ? (
            <div className="flex flex-col gap-2 pt-4 border-t border-slate-50 mt-4 sm:flex-row sm:flex-wrap sm:gap-4">
              <Button
                variant="outline"
                onClick={() => verifyTaxpayerMutation.mutate()}
                disabled={
                  verifyTaxpayerMutation.isPending ||
                  !deviceId ||
                  !activationKey ||
                  !deviceSerialNo
                }
                className="flex-1 h-11 rounded-xl font-bold"
              >
                {verifyTaxpayerMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                ) : (
                  "1. Verify Taxpayer"
                )}
              </Button>
              <Button
                onClick={() => registerDeviceMutation.mutate()}
                disabled={
                  registerDeviceMutation.isPending ||
                  !deviceId ||
                  !activationKey
                }
                className="flex-1 h-11 rounded-xl font-bold btn-gradient"
              >
                {registerDeviceMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                ) : isRegistered ? (
                  "Refresh Keys"
                ) : (
                  "2. Register Device"
                )}
              </Button>
              {isEditing && (
                <Button
                  variant="ghost"
                  onClick={() => setIsEditing(false)}
                  className="h-11 rounded-xl"
                >
                  Cancel
                </Button>
              )}
            </div>
          ) : (
            <div className="p-3 sm:p-4 rounded-2xl border border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3 group transition-all">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center shadow-inner ${!hasConnectivityResult ? "bg-slate-100 text-slate-500" : isOnline ? "bg-green-100 text-green-600" : "bg-red-100 text-red-600"}`}
                >
                  {isPinging ? (
                    <RefreshCw className="w-6 h-6 animate-spin opacity-50" />
                  ) : isOnline || !hasConnectivityResult ? (
                    <Wifi className="w-6 h-6" />
                  ) : (
                    <WifiOff className="w-6 h-6" />
                  )}
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold text-slate-900 leading-none mb-1">
                    {isPinging
                      ? "Checking connection..."
                      : !hasConnectivityResult
                        ? "Device Registered"
                        : isOnline
                        ? "Device Online"
                        : "Connection Failed"}
                  </h4>
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-bold text-slate-500 uppercase tracking-tighter">
                    <span>
                      SN:{" "}
                      <span className="break-all text-blue-600 font-mono">
                        {activeSerialNo || "Pending"}
                      </span>
                    </span>
                    <span className="opacity-30">|</span>
                    <span className="text-indigo-600">
                      {company.fiscalDayOpen
                        ? `Day ${company.currentFiscalDayNo} Open`
                        : "Day Closed"}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowConnectivityDialog(true);
                    if (!hasConnectivityResult && !isPinging) testConnectivityMutation.mutate();
                  }}
                  className="h-11 flex-1 px-3 rounded-xl gap-2 font-bold text-xs sm:flex-none"
                >
                  <Activity className="w-3.5 h-3.5" /> Diagnostics
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditing(true)}
                  className="h-11 flex-1 px-3 rounded-xl font-bold text-xs sm:flex-none"
                >
                  Edit Config
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {isRegistered && (
        <div className="space-y-6 pt-4 border-t border-slate-100">
          <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2 xl:gap-6">
            <div className="space-y-3">
              <h4 className=" font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <RefreshCw className="w-4 h-4" /> Day Controls
              </h4>
              <DayManagementControls company={company} variant="light" />
            </div>

            <div className="space-y-3">
              <h4 className=" font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <RefreshCw className="w-4 h-4" /> Maintenance
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-11 rounded-xl font-bold text-xs"
                  onClick={() => syncConfigMutation.mutate()}
                  disabled={syncConfigMutation.isPending}
                >
                  {syncConfigMutation.isPending ? (
                    <Loader2 className="w-3 h-3 animate-spin mr-2" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 mr-2" />
                  )}
                  Sync Tax Config
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-11 rounded-xl font-bold text-xs"
                  onClick={() => testConnectivityMutation.mutate()}
                  disabled={testConnectivityMutation.isPending}
                >
                  {testConnectivityMutation.isPending ? (
                    <Loader2 className="w-3 h-3 animate-spin mr-2" />
                  ) : (
                    <Activity className="w-3.5 h-3.5 mr-2" />
                  )}
                  Test Hardware
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-11 rounded-xl font-bold text-xs md:col-span-2"
                  onClick={() => createSampleDocumentsMutation.mutate()}
                  disabled={createSampleDocumentsMutation.isPending}
                >
                  {createSampleDocumentsMutation.isPending ? (
                    <Loader2 className="w-3 h-3 animate-spin mr-2" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 mr-2" />
                  )}
                  Create {fa.authorityShortName} Samples
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-11 rounded-xl font-bold text-xs md:col-span-2"
                  onClick={() => downloadSampleScriptMutation.mutate()}
                  disabled={downloadSampleScriptMutation.isPending}
                >
                  {downloadSampleScriptMutation.isPending ? (
                    <Loader2 className="w-3 h-3 animate-spin mr-2" />
                  ) : (
                    <Download className="w-3.5 h-3.5 mr-2" />
                  )}
                  Download {fa.authorityShortName} Script
                </Button>
              </div>
            </div>
          </div>

          <Accordion
            type="single"
            collapsible
            className="w-full border border-slate-100 rounded-2xl overflow-hidden shadow-sm"
          >
            <AccordionItem value="danger" className="border-none">
              <AccordionTrigger className="min-h-11 px-3 py-3 text-left sm:px-6 sm:py-4 hover:no-underline bg-slate-50/50 text-red-600 font-bold text-xs uppercase tracking-widest">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="w-4 h-4" /> Advanced Hardware Reset
                  (Danger Zone)
                </div>
              </AccordionTrigger>
              <AccordionContent className="p-3 sm:p-6 bg-white space-y-4">
                <p className="text-xs text-slate-500 italic mb-4">
                  Manual counter overrides are for{" "}
                  <strong>catastrophic recovery only</strong>. Incorrect values
                  will stop your business from fiscalizing receipts.
                </p>
                <AdvancedResetControls company={company} />
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="logs" className="border-t border-slate-100">
              <AccordionTrigger className="min-h-11 px-3 py-3 text-left sm:px-6 sm:py-4 hover:no-underline bg-slate-50/50 text-slate-700 font-bold text-xs uppercase tracking-widest">
                <div className="flex items-center gap-3">
                  <Activity className="w-4 h-4" /> Registration & Activity Logs
                </div>
              </AccordionTrigger>
              <AccordionContent className="p-3 sm:p-6 bg-white space-y-4">
                <RegistrationLogs company={company} />
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      )}

      <Dialog
        open={showConnectivityDialog}
        onOpenChange={setShowConnectivityDialog}
      >
        <DialogContent className="sm:max-w-md sm:rounded-[2rem]">
          <DialogHeader>
            <DialogTitle className="text-xl font-black font-display">
              Connectivity Diagnostics
            </DialogTitle>
            <DialogDescription className="font-medium">
              Physical device & Gateway link assessment
            </DialogDescription>
          </DialogHeader>
          {isPinging && <p role="status" className="text-sm text-muted-foreground">Checking the device and gateway…</p>}
          {testConnectivityMutation.isError && !isPinging && (
            <Button variant="outline" onClick={() => testConnectivityMutation.mutate()}>Retry diagnostics</Button>
          )}
          {connectivityResult && (
            <div className="space-y-6 pt-4">
              <div
                className={`p-3 sm:p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-2 ${connectivityResult.overallStatus === "Online" ? "bg-green-50/50 border-green-100" : "bg-red-50/50 border-red-100"}`}
              >
                <span className="font-black text-xs uppercase tracking-widest text-slate-500">
                  Gateway Status
                </span>
                <Badge
                  className={`px-4 py-1 rounded-full font-black ${connectivityResult.overallStatus === "Online" ? "bg-green-600" : "bg-red-600"}`}
                >
                  {connectivityResult.overallStatus.toUpperCase()}
                </Badge>
              </div>
              <div className="space-y-3">
                {connectivityResult.checks.map((check: any, i: number) => (
                  <div
                    key={i}
                    className="flex items-start gap-4 p-3 rounded-xl hover:bg-slate-50 transition-colors border border-transparent hover:border-slate-100"
                  >
                    {check.status === "success" ? (
                      <CheckCircle2 className="w-5 h-5 text-green-500 -mt-0.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-red-500 -mt-0.5 shrink-0" />
                    )}
                    <div>
                      <p className="font-bold  text-slate-900 leading-tight">
                        {check.name}
                      </p>
                      <p className="break-words [overflow-wrap:anywhere] text-[11px] text-slate-500 mt-0.5 font-medium leading-relaxed">
                        {check.message}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-slate-300 font-black text-center uppercase tracking-widest pt-4">
                Session ID: {company.id}-{Date.now().toString().slice(-4)}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AdvancedResetControls({ company }: { company: any }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [globalNumber, setGlobalNumber] = useState(
    company.lastReceiptGlobalNo?.toString() || "",
  );
  const [dailyCounter, setDailyCounter] = useState(
    company.dailyReceiptCount?.toString() || "",
  );
  const [previousHash, setPreviousHash] = useState(
    company.lastFiscalHash || "",
  );

  const resetMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch(
        `/api/companies/${company.id}/zimra/config/reset`,
        {
          method: "POST",
          body: JSON.stringify({
            globalNumber: globalNumber ? Number(globalNumber) : undefined,
            dailyCounter: dailyCounter ? Number(dailyCounter) : undefined,
            previousHash: previousHash === "" ? "" : previousHash,
          }),
        },
      );
      if (!res.ok) throw await res.json();
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.companies.get.path, company.id] });
      queryClient.invalidateQueries({ queryKey: ["/api/companies", company.id, "branches"] });
      toast({
        title: "Counters Fixed",
        description: "Hardware counters have been updated.",
        className: "bg-orange-100 text-orange-900",
      });
    },
    onError: (err: any) => {
      toast({
        title: "Update Failed",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-3 xl:items-end">
      <div className="space-y-2">
        <Label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">
          Last Global Receipt #
        </Label>
        <Input
          value={globalNumber}
          onChange={(e) => setGlobalNumber(e.target.value)}
          placeholder="0"
          className="h-10 text-xs font-mono bg-slate-50 border-slate-200"
        />
      </div>
      <div className="space-y-2">
        <Label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">
          Last Daily Receipt #
        </Label>
        <Input
          value={dailyCounter}
          onChange={(e) => setDailyCounter(e.target.value)}
          placeholder="0"
          className="h-10 text-xs font-mono bg-slate-50 border-slate-200"
        />
      </div>
      <Button
        variant="destructive"
        size="sm"
        className="h-11 rounded-xl font-bold text-xs shadow-lg shadow-red-200"
        onClick={() =>
          confirm(
            "⚠️ POTENTIAL COMPLIANCE RISK: Manual reset detected. Confirm?",
          ) && resetMutation.mutate()
        }
        disabled={resetMutation.isPending}
      >
        {resetMutation.isPending ? "Applying..." : "Override Counters"}
      </Button>
      <div className="xl:col-span-3 space-y-2">
        <Label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">
          Chain Validation Hash (Fiscal Hash)
        </Label>
        <Input
          value={previousHash}
          onChange={(e) => setPreviousHash(e.target.value)}
          placeholder="Leave empty to clear starting state"
          className="h-10 text-xs font-mono bg-slate-50 border-slate-200"
        />
      </div>
    </div>
  );
}

function RegistrationLogs({ company }: { company: any }) {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: [`/api/companies/${company.id}/zimra/logs`],
    queryFn: async () => {
      const res = await apiFetch(
        `/api/companies/${company.id}/zimra/logs?limit=50`,
      );
      return res.json();
    },
  });

  const registrationLogs = logs.filter(
    (l: any) =>
      l.endpoint === "Device Registration" || l.endpoint === "Verify Taxpayer",
  );

  if (isLoading)
    return (
      <div className="p-4 flex justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-slate-300" />
      </div>
    );

  if (registrationLogs.length === 0)
    return (
      <p className="text-xs text-slate-500 italic p-4 text-center border border-slate-100 rounded-xl bg-slate-50">
        No registration logs found recently.
      </p>
    );

  return (
    <div className="space-y-3">
      {registrationLogs.map((log: any) => (
        <div
          key={log.id}
          className="p-3 bg-slate-50 border border-slate-100 rounded-xl "
        >
          <div className="flex flex-wrap justify-between items-start gap-2 mb-2">
            <Badge
              variant="outline"
              className={
                log.statusCode === 200
                  ? "bg-green-50 text-green-700 border-green-200"
                  : "bg-red-50 text-red-700 border-red-200"
              }
            >
              {log.endpoint}
            </Badge>
            <span className="text-[10px] text-slate-400 font-bold uppercase">
              {new Date(log.createdAt).toLocaleString()}
            </span>
          </div>
          <div className="text-xs font-mono bg-white p-2 rounded-lg border border-slate-100 overflow-x-auto text-slate-600">
            <div>
              <strong>Request:</strong>{" "}
              {log.requestPayload?.deviceSerialNo
                ? `Serial: "${log.requestPayload.deviceSerialNo}"`
                : JSON.stringify(log.requestPayload).substring(0, 50) + "..."}
            </div>
            <div className="mt-1">
              {log.statusCode === 200 ? (
                <span className="text-green-600 font-bold">
                  Status: SUCCESS
                </span>
              ) : (
                <span className="text-red-600 font-bold">
                  Error: {log.errorMessage || "Failed"}
                </span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
