import { matchesEmployeeSearch } from "./employee-search";
import { ListPagination, useListPagination } from "@/components/hr/pagination";
import { Link } from "wouter";
import { isHrOnly } from "@/lib/product-scope";
import { cn } from "@/lib/utils";
import { useState, useRef } from "react";
import { downloadExcel } from "@/lib/export-utils";
import { useQuery, useMutation } from "@tanstack/react-query";
import { 
  Plus, 
  Search, 
  MoreVertical,
  Mail,
  Phone,
  Briefcase,
  Loader2,
  Upload,
  Download,
  Trash2,
  ShieldAlert,
  Wallet,
  X,
  BadgeDollarSign,
  History,
  FileCheck,
  FolderCog,
  Check,
  ChevronLeft,
  ChevronRight,
  AlertCircle
} from "lucide-react";
import Papa from "papaparse";
import { format } from "date-fns";
import { HRLayout } from "./layout";
import { StaffFileDialog } from "@/components/hr/StaffFileDialog";
import { PayrollSettingsDialog } from "@/components/hr/PayrollSettingsDialog";
import { PayrollElementRulesDialog } from "@/components/hr/PayrollElementRulesDialog";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import { usePermissions } from "@/hooks/use-permissions";
import { useBranchContext } from "@/lib/branch-context";
import { currencySign, displayCurrency, formatMoney } from "@shared/currency";
import { Badge } from "@/components/ui/badge";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

import { LoadingRows } from "@/components/ui/page-skeleton";
import { jurisdictionForCountry } from "@shared/statutory/jurisdictions";
import {
  nextStaffNumber,
  normalizeStaffNumber,
  STAFF_NUMBER_PATTERN,
} from "@shared/staff-file";
import { PAY_FREQUENCIES } from "@shared/payroll-calendar";

const EMPLOYEE_STEPS = [
  { id: "personal", label: "Personal" },
  { id: "contact", label: "Contact" },
  { id: "kin", label: "Next of Kin" },
  { id: "banking", label: "Banking" },
  { id: "statutory", label: "Statutory" },
  { id: "salary", label: "Contract" },
  { id: "review", label: "Review" },
] as const;

export default function HREmployees() {
  const { user } = useAuth();
  const { activeCompanyId, activeCompany } = useActiveCompany(!!user, user?.id ?? null);
  const { branches } = useBranchContext();
  const companyId = activeCompanyId ?? null;
  // A contract can only be priced in a currency this country's payroll runs in.
  const contractCurrencies = jurisdictionForCountry(activeCompany?.country).currencies;
  // Amounts print with the sign of the currency they are actually held in.
  const companyCurrency = String(activeCompany?.currency || "USD");
  const money = (value: unknown, code?: string | null) => formatMoney(value, displayCurrency(code || companyCurrency));
  const { toast } = useToast();
  const fa = useFiscalAuthority();
  // The payroll routes answer 403 for these writes anyway; hiding the control
  // keeps a viewer from clicking their way to an error they cannot act on
  // (same gate the Payroll Processing page uses).
  const { can } = usePermissions();
  const canApprovePayroll = can("payroll.approve");
  const canManagePayroll = can("payroll.write");

  const [search, setSearch] = useState(()=>new URLSearchParams(window.location.search).get("staff") ?? "");
  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [isContractModalOpen, setIsContractModalOpen] = useState(false);
  const [isStatutoryModalOpen, setIsStatutoryModalOpen] = useState(false);
  const [isRecurringModalOpen, setIsRecurringModalOpen] = useState(false);
  const [isSettingsDialogOpen, setIsSettingsDialogOpen] = useState(false);
  const [isElementRulesOpen, setIsElementRulesOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [activeTab, setActiveTab] = useState<string>("personal");
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<number[]>([]);
  const [staffFileModal, setStaffFileModal] = useState<{ employee: any; open: boolean }>({ employee: null, open: false });
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    employeeNumber: "",
    nationalId: "",
    email: "",
    phone: "",
    bankName: "",
    bankBranch: "",
    bankAccountNumber: "",
    ecocashNumber: "",
    title: "",
    dateOfBirth: "",
    gender: "",
    maritalStatus: "",
    physicalAddress: "",
    postalAddress: "",
    nextOfKinName: "",
    nextOfKinRelationship: "",
    nextOfKinPhone: "",
    nextOfKinAddress: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    emergencyContactRelation: "",
    terminationType: "",
    terminationReason: ""
  });

  const [contractData, setContractData] = useState({
    contractType: "PERMANENT",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    probationEndDate: "",
    baseSalary: "0",
    currency: "USD",
    usdPercentage: "100",
    zigPercentage: "0",
    payFrequency: "MONTHLY",
    payGradeId: "" as string | number,
  });

  const [statutoryData, setStatutoryData] = useState({
    nationalId: "",
    nssaNumber: "",
    employeeBpNumber: "", zimraTaxNumber: ""
  });

  const [newRecurringItem, setNewRecurringItem] = useState({
    currency: "",
    type: "ALLOWANCE",
    name: "",
    amount: "",
    isTaxable: true,
    isTaxDeductible: false,
    startDate: new Date().toISOString().slice(0, 10),
  });

  const parseApiError = (error: any, fallback: string) => {
    const raw = error?.message ?? String(error ?? fallback);
    const jsonStart = raw.indexOf("{");
    if (jsonStart >= 0) {
      try {
        const parsed = JSON.parse(raw.slice(jsonStart));
        if (parsed.message) return String(parsed.message);
        if (Array.isArray(parsed.details) && parsed.details.length > 0) {
          return parsed.details
            .slice(0, 3)
            .map((d: any) => `${(d.path || []).join(".") || "field"}: ${d.message}`)
            .join("; ");
        }
        if (parsed.error) return String(parsed.error);
      } catch {
        // fall through to raw text
      }
    }
    return raw || fallback;
  };

  // Empty form inputs arrive as "". Convert to undefined so the API can apply
  // defaults, and nest contract fields under `contract` as the API expects.
  const cleanText = (v: any) => {
    const s = typeof v === "string" ? v.trim() : v;
    return s === "" || s === undefined ? undefined : s;
  };

  const buildEmployeePayload = () => {
    const nationalId = cleanText(statutoryData.nationalId) ?? cleanText(formData.nationalId);
    return {
      firstName: cleanText(formData.firstName),
      lastName: cleanText(formData.lastName),
      employeeNumber: cleanText(formData.employeeNumber),
      nationalId,
      email: cleanText(formData.email),
      phone: cleanText(formData.phone),
      bankName: cleanText(formData.bankName),
      bankBranch: cleanText(formData.bankBranch),
      bankAccountNumber: cleanText(formData.bankAccountNumber),
      ecocashNumber: cleanText(formData.ecocashNumber),
      title: cleanText(formData.title),
      dateOfBirth: cleanText(formData.dateOfBirth),
      gender: cleanText(formData.gender),
      maritalStatus: cleanText(formData.maritalStatus),
      physicalAddress: cleanText(formData.physicalAddress),
      postalAddress: cleanText(formData.postalAddress),
      nextOfKinName: cleanText(formData.nextOfKinName),
      nextOfKinRelationship: cleanText(formData.nextOfKinRelationship),
      nextOfKinPhone: cleanText(formData.nextOfKinPhone),
      nextOfKinAddress: cleanText(formData.nextOfKinAddress),
      emergencyContactName: cleanText(formData.emergencyContactName),
      emergencyContactPhone: cleanText(formData.emergencyContactPhone),
      emergencyContactRelation: cleanText(formData.emergencyContactRelation),
      nssaNumber: cleanText(statutoryData.nssaNumber),
      employeeBpNumber: cleanText(statutoryData.employeeBpNumber),
      zimraTaxNumber: cleanText(statutoryData.zimraTaxNumber),
      contract: {
        contractType: contractData.contractType || "PERMANENT",
        startDate: cleanText(contractData.startDate) || new Date().toISOString().slice(0, 10),
        endDate: cleanText(contractData.endDate),
        baseSalary: cleanText(contractData.baseSalary) ?? "0",
        currency: contractData.currency || "USD",
        usdPercentage: cleanText(contractData.usdPercentage) ?? "100",
        zigPercentage: cleanText(contractData.zigPercentage) ?? "0",
        payFrequency: contractData.payFrequency || "MONTHLY",
        payGradeId: contractData.payGradeId === "" || contractData.payGradeId === "none" || contractData.payGradeId === undefined
          ? undefined
          : Number(contractData.payGradeId),
        probationEndDate: cleanText(contractData.probationEndDate),
      },
      terminationType: cleanText(formData.terminationType),
      terminationReason: cleanText(formData.terminationReason),
    };
  };

  const validateEmployeePayload = (payload: ReturnType<typeof buildEmployeePayload>) => {
    if (!payload.firstName || !payload.lastName) return "First name and last name are required.";
    // A blank staff number is the normal path now: cleanText() drops it from the
    // payload and the server allocates the next number in the company's scheme.
    if (!payload.nationalId) return "National ID is required (Statutory step).";
    if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(payload.email))) return `"${payload.email}" is not a valid email address.`;
    const usd = Number(payload.contract.usdPercentage || 0);
    const zig = Number(payload.contract.zigPercentage || 0);
    if (!Number.isFinite(usd+zig) || usd<0 || zig<0 || Math.abs(usd + zig - 100)>0.000001) return "USD and ZiG salary split percentages must total 100.";
    if (Number.isNaN(Number(payload.contract.baseSalary))) return "Base salary must be a valid number.";
    return null;
  };

  const validateWizardStep = (step: number): string | null => {
    switch (step) {
      case 0:
        if (!formData.firstName.trim() || !formData.lastName.trim()) return "First name and last name are required.";
        if (normalizedEmployeeNumber && !employeeNumberFormatValid) {
          return "Employee number must be 2-30 letters, numbers, hyphens or slashes.";
        }
        if (normalizedEmployeeNumber && isCheckingNumber) return "Still checking that employee number. Please wait.";
        if (normalizedEmployeeNumber && employeeNumberFormatValid && numberCheckFailed) {
          return "Could not check that employee number. Please retry or use a different number.";
        }
        if (normalizedEmployeeNumber && numberCheck?.available === false) {
          return numberCheck.reason === "taken"
            ? `Employee number ${normalizedEmployeeNumber} is already used by ${numberCheck.employeeName || "another employee"}.`
            : "That employee number is not valid.";
        }
        return null;
      case 1:
        if (formData.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
          return "Enter a valid email address or leave it blank.";
        }
        return null;
      case 4:
        if (!statutoryData.nationalId.trim()) return "National ID is required for ZIMRA reporting.";
        return null;
      case 5: {
        if (!String(contractData.baseSalary).trim() || !Number.isFinite(Number(contractData.baseSalary)) || Number(contractData.baseSalary) < 0) {
          return "Base salary must be zero or a positive number.";
        }
        const usd = Number(contractData.usdPercentage || 0);
        const zig = Number(contractData.zigPercentage || 0);
        if (!Number.isFinite(usd+zig) || usd<0 || zig<0 || Math.abs(usd + zig - 100)>0.000001) return "USD and ZiG salary split percentages must total 100.";
        return null;
      }
      default:
        return null;
    }
  };

  const goToWizardStep = (step: number) => {
    const error = validateWizardStep(wizardStep);
    if (error) {
      toast({ title: "Check this step", description: error, variant: "destructive" });
      return;
    }
    setWizardStep(step);
    setActiveTab(EMPLOYEE_STEPS[step].id);
  };

  const { data: employees = [] as any[], isLoading } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/payroll/employees`],
    enabled: !!companyId,
  });

  // One summary query for the whole directory - never a query per row.
  const staffFileSummaryKey = `/api/companies/${companyId}/payroll/staff-file/summary`;
  const payrollSettingsKey = `/api/companies/${companyId}/payroll/settings`;
  const { data: staffFileSummary } = useQuery<any>({
    queryKey: [staffFileSummaryKey],
    enabled: !!companyId,
  });
  const { data: payrollSettings } = useQuery<any>({
    queryKey: [payrollSettingsKey],
    enabled: !!companyId,
  });

  const fileStatusById = new Map<number, any>();
  for (const row of (staffFileSummary?.employees ?? []) as any[]) {
    fileStatusById.set(row.id, row.fileStatus);
  }

  // Preview of what a blank staff number will become, straight from the
  // company's numbering scheme (shared helper, so the settings dialog and
  // the server agree on the shape).
  const nextStaffPreview = payrollSettings
    ? nextStaffNumber(
        String(payrollSettings.staffNumberPrefix ?? ""),
        Number(payrollSettings.staffNumberDigits) || 4,
        Number(payrollSettings.staffNumberNext) || 1,
      )
    : null;

  // The wizard checks a typed staff number before the user can continue. The
  // server repeats the check on submit, so stale UI state cannot create a
  // duplicate even if two people type the same number at once.
  const normalizedEmployeeNumber = normalizeStaffNumber(formData.employeeNumber) ?? "";
  const employeeNumberFormatValid =
    !normalizedEmployeeNumber || STAFF_NUMBER_PATTERN.test(normalizedEmployeeNumber);
  const isCreatingEmployee = isEmployeeModalOpen && !selectedEmployeeId;
  const {
    data: numberCheck,
    isFetching: isFetchingNumberCheck,
    isPending: isNumberCheckPending,
    isError: numberCheckFailed,
    refetch: refetchNumberCheck,
  } = useQuery<any>({
    queryKey: [`/api/companies/${companyId}/payroll/employees/check-number`, { value: normalizedEmployeeNumber }],
    enabled:
      isCreatingEmployee &&
      !!companyId &&
      !!normalizedEmployeeNumber &&
      employeeNumberFormatValid,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const isCheckingNumber = isFetchingNumberCheck || isNumberCheckPending;

  const { data: payGrades = [] as any[] } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/payroll/pay-grades`],
    enabled: !!companyId,
  });

  const createEmployeeMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/employees`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/employees`] });
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/employees/check-number`] });
      // Auto-allocation advances the company counter, so refresh the preview.
      queryClient.invalidateQueries({ queryKey: [payrollSettingsKey] });
      setIsEmployeeModalOpen(false);
      setWizardStep(0);
      setActiveTab("personal");
      setFormData({ firstName: "", lastName: "", employeeNumber: "", nationalId: "", email: "", phone: "", bankName: "", bankBranch: "", bankAccountNumber: "", ecocashNumber: "", title: "", dateOfBirth: "", gender: "", maritalStatus: "", physicalAddress: "", postalAddress: "", nextOfKinName: "", nextOfKinRelationship: "", nextOfKinPhone: "", nextOfKinAddress: "", emergencyContactName: "", emergencyContactPhone: "", emergencyContactRelation: "", terminationType: "", terminationReason: "" });
      toast({ title: "Employee created successfully" });
    },
    onError: (error: any) => {
      if (error?.status === 409 || error?.code === "CONFLICT") {
        queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/employees/check-number`] });
      }
      toast({ title: "Failed to create employee", description: parseApiError(error, "Could not create employee."), variant: "destructive" });
    }
  });

  const updateContractMutation = useMutation({
    mutationFn: async (data: any) => {
      const cleaned = {
        contractType: data.contractType || "PERMANENT",
        startDate: data.startDate || new Date().toISOString().slice(0, 10),
        endDate: data.endDate || null,
        baseSalary: data.baseSalary ?? "0",
        currency: data.currency || "USD",
        usdPercentage: data.usdPercentage ?? "100",
        zigPercentage: data.zigPercentage ?? "0",
        payFrequency: data.payFrequency || "MONTHLY",
        payGradeId: data.payGradeId === "" || data.payGradeId === "none" || data.payGradeId === undefined
          ? null
          : Number(data.payGradeId),
        probationEndDate: data.probationEndDate || null,
      };
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/employees/${selectedEmployeeId}/contract`, cleaned);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/employees`] });
      setIsContractModalOpen(false);
      toast({ title: "Contract updated successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to update contract", description: parseApiError(error, "Could not update contract."), variant: "destructive" });
    }
  });

  const updateEmployeeMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("PUT", `/api/companies/${companyId}/payroll/employees/${selectedEmployeeId}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/employees`] });
      setIsEmployeeModalOpen(false);
      toast({ title: "Employee updated successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Update failed", description: parseApiError(error, "Could not update employee."), variant: "destructive" });
    }
  });

  const effectiveElementsKey = [`/api/companies/${companyId}/payroll/employees/${selectedEmployeeId}/effective-elements`];
  const personalItemsKey = [`/api/companies/${companyId}/payroll/employees/${selectedEmployeeId}/recurring-items`];
  const { data: recurringItems = [], isLoading: isLoadingRecurring } = useQuery<any[]>({
    queryKey: effectiveElementsKey,
    enabled: !!companyId && !!selectedEmployeeId && isRecurringModalOpen,
  });

  const addRecurringItemMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/employees/${selectedEmployeeId}/recurring-items`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: personalItemsKey });
      queryClient.invalidateQueries({ queryKey: effectiveElementsKey });
      setNewRecurringItem(prev=>({...prev,name:"",amount:""}));
      toast({ title: "Item added for future payroll calculations" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to add item", description: error.message, variant: "destructive" });
    }
  });

  const toggleRecurringItemMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: number, isActive: boolean }) => {
      const res = await apiRequest("PUT", `/api/companies/${companyId}/payroll/recurring-items/${id}`, { isActive });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: personalItemsKey });
      queryClient.invalidateQueries({ queryKey: effectiveElementsKey });
      toast({ title: "Status updated" });
    }
  });

  const importEmployeesMutation = useMutation({
    mutationFn: async (data: any[]) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/employees/import`, { rows: data, fileName: importFileName.current });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/employees`] });
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/employees/check-number`] });
      setImportResult(data);
      toast({
        title: data.errors > 0 ? "Import completed with errors" : "Import Successful",
        description: data.message || `Imported ${data.imported} employees.`,
        variant: data.errors > 0 ? "default" : "default",
      });
    },
    onError: (error: any) => {
      toast({ title: "Import Failed", description: error.message, variant: "destructive" });
    }
  });

  const importFileName = useRef<string | null>(null);
  const [importResult, setImportResult] = useState<any | null>(null);

  const [salaryModal, setSalaryModal] = useState<{ employee: any; open: boolean }>({ employee: null, open: false });
  const [salaryForm, setSalaryForm] = useState({ newBaseSalary: "", reason: "", effectiveDate: new Date().toISOString().slice(0, 10) });
  const [timelineModal, setTimelineModal] = useState<{ employee: any; open: boolean }>({ employee: null, open: false });

  const { data: timelineData } = useQuery<any>({
    queryKey: [`/api/companies/${companyId}/payroll/employees/${timelineModal.employee?.id}/timeline`],
    enabled: !!companyId && !!timelineModal.employee?.id && timelineModal.open,
  });

  const { data: salaryHistory = [] as any[] } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/payroll/employees/${salaryModal.employee?.id}/salary-changes`],
    enabled: !!companyId && !!salaryModal.employee?.id && salaryModal.open,
  });

  const salaryChangeMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/employees/${salaryModal.employee.id}/salary-change`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/salary-changes/pending`] });
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/employees/${salaryModal.employee?.id}/salary-changes`] });
      toast({ title: "Salary change requested", description: "It will apply after an approver approves it." });
      setSalaryForm({ newBaseSalary: "", reason: "", effectiveDate: new Date().toISOString().slice(0, 10) });
    },
    onError: (error: any) => {
      toast({ title: "Request failed", description: error.message, variant: "destructive" });
    }
  });

  const openSalaryChangeModal = (employee: any) => {
    setSalaryModal({ employee, open: true });
    setSalaryForm({
      newBaseSalary: employee.contracts?.[0]?.baseSalary ?? "",
      reason: "",
      effectiveDate: new Date().toISOString().slice(0, 10),
    });
  };

  const submitSalaryChange = (e: React.FormEvent) => {
    e.preventDefault();
    salaryChangeMutation.mutate({
      ...salaryForm,
      newBaseSalary: parseFloat(salaryForm.newBaseSalary),
      currency: salaryModal.employee.contracts?.[0]?.currency || "USD",
      payFrequency: salaryModal.employee.contracts?.[0]?.payFrequency || "MONTHLY",
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    importFileName.current = file.name;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const mappedData = results.data.map((row: any) => ({
          employeeNumber: row['Employee Number'] || row.employeeNumber,
          firstName: row['First Name'] || row.firstName,
          lastName: row['Last Name'] || row.lastName,
          nationalId: row['National ID'] || row.nationalId,
          email: row['Email'] || row.email,
          phone: row['Phone'] || row.phone,
          departmentCode: row['Department'] || row.departmentCode,
          positionTitle: row['Position'] || row.positionTitle,
          branchCode: row['Branch'] || row.branchCode,
          joiningDate: row['Joining Date'] || row['Date of Join'] || row.joiningDate,
          nssaNumber: row['NSSA Number'] || row.nssaNumber,
          zimraTaxNumber: row['Fiscal Tax Number'] || row['Fiscal Number'] || row.zimraTaxNumber,
          baseSalary: row['Base Salary'] || row.baseSalary,
          currency: row['Currency'] || row.currency,
          usdPercentage: row['USD %'] || row.usdPercentage,
          zigPercentage: row['ZiG %'] || row.zigPercentage,
          contractType: row['Contract Type'] || row.contractType,
          payFrequency: row['Pay Frequency'] || row.payFrequency,
          bankName: row['Bank Name'] || row.bankName,
          bankBranch: row['Bank Branch'] || row['Branch Code'] || row.bankBranch,
          bankAccountNumber: row['Account Number'] || row.bankAccountNumber,
          ecocashNumber: row['Ecocash Number'] || row.ecocashNumber,
        }));
        importEmployeesMutation.mutate(mappedData);
      },
      error: (error) => {
        toast({ title: "Failed to parse CSV", description: error.message, variant: "destructive" });
      }
    });
  };

  const handleExport = () => {
    downloadExcel(`/api/companies/${companyId}/payroll/employees/export`, `employees_export_${new Date().toISOString().split("T")[0]}.csv`);
  };

  const handleSaveEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployeeId && wizardStep < EMPLOYEE_STEPS.length - 1) {
      goToWizardStep(wizardStep + 1);
      return;
    }
    if (!selectedEmployeeId) {
      for (let step = 0; step < EMPLOYEE_STEPS.length; step++) {
        const stepError = validateWizardStep(step);
        if (stepError) {
          setWizardStep(step);
          setActiveTab(EMPLOYEE_STEPS[step].id);
          toast({ title: `Check step ${step + 1}`, description: stepError, variant: "destructive" });
          return;
        }
      }
    }
    const payload = buildEmployeePayload();
    const validationError = validateEmployeePayload(payload);
    if (validationError) {
      toast({ title: "Check the form", description: validationError, variant: "destructive" });
      return;
    }
    if (selectedEmployeeId) {
      updateEmployeeMutation.mutate(payload);
    } else {
      // The remembered branch is a global choice and can belong to another
      // company, so it is only sent when this company actually has it; otherwise
      // the backend puts the employee on the company's first branch.
      const storedBranch = Number(localStorage.getItem("selectedBranchId"));
      const branchBelongsHere = branches.some((b: any) => b.id === storedBranch);
      createEmployeeMutation.mutate({
        ...payload,
        ...(Number.isInteger(storedBranch) && storedBranch > 0 && branchBelongsHere ? { branchId: storedBranch } : {}),
      });
    }
  };

  const handleUpdateContract = (e: React.FormEvent) => {
    e.preventDefault();
    updateContractMutation.mutate({ ...contractData });
  };

  const handleUpdateStatutory = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedEmployeeId) {
      updateEmployeeMutation.mutate({
        id: selectedEmployeeId,
        ...statutoryData,
      });
    }
  };

  const handleAddRecurringItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedEmployeeId) {
      addRecurringItemMutation.mutate({
        employeeId: selectedEmployeeId,
        ...newRecurringItem,
        amount: parseFloat(newRecurringItem.amount)
      });
    }
  };

  const openRecurringModal = (employee: any) => {
    setSelectedEmployeeId(employee.id);
    const code = employee.contracts?.find((c:any)=>c.isActive !== false)?.currency;
    setNewRecurringItem({type:"ALLOWANCE", currency:code==="SPLIT"?"USD":code || "",name:"",amount:"",isTaxable:true,isTaxDeductible:false,startDate:new Date().toISOString().slice(0,10)});
    setIsRecurringModalOpen(true);
  };

  const openEmployeeModal = (employee?: any) => {
    setWizardStep(0);
    setActiveTab("personal");
    if (employee) {
      setSelectedEmployeeId(employee.id);
      setFormData({
        firstName: employee.firstName || "",
        lastName: employee.lastName || "",
        employeeNumber: employee.employeeNumber || "",
        nationalId: employee.nationalId || "",
        email: employee.email || "",
        phone: employee.phone || "",
        bankName: employee.bankName || "",
        bankBranch: employee.bankBranch || "",
        bankAccountNumber: employee.bankAccountNumber || "",
        ecocashNumber: employee.ecocashNumber || "",
        title: employee.title || "",
        dateOfBirth: employee.dateOfBirth || "",
        gender: employee.gender || "",
        maritalStatus: employee.maritalStatus || "",
        physicalAddress: employee.physicalAddress || "",
        postalAddress: employee.postalAddress || "",
        nextOfKinName: employee.nextOfKinName || "",
        nextOfKinRelationship: employee.nextOfKinRelationship || "",
        nextOfKinPhone: employee.nextOfKinPhone || "",
        nextOfKinAddress: employee.nextOfKinAddress || "",
        emergencyContactName: employee.emergencyContactName || "",
        emergencyContactPhone: employee.emergencyContactPhone || "",
        emergencyContactRelation: employee.emergencyContactRelation || "",
        terminationType: employee.terminationType || "",
        terminationReason: employee.terminationReason || "",
      });
      setStatutoryData({
        nationalId: employee.nationalId || "",
        nssaNumber: employee.nssaNumber || "",
        employeeBpNumber: employee.employeeBpNumber || "",
        zimraTaxNumber: employee.zimraTaxNumber || "",
      });
      const contract = employee.contracts?.[0];
      if (contract) {
        setContractData({
          contractType: contract.contractType || "PERMANENT",
          startDate: contract.startDate ? new Date(contract.startDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
          endDate: contract.endDate ? new Date(contract.endDate).toISOString().slice(0, 10) : "",
          probationEndDate: contract.probationEndDate ? new Date(contract.probationEndDate).toISOString().slice(0, 10) : "",
          baseSalary: contract.baseSalary ? String(contract.baseSalary) : "0",
          currency: contract.currency || "USD",
          usdPercentage: contract.usdPercentage ? String(contract.usdPercentage) : "100",
          zigPercentage: contract.zigPercentage ? String(contract.zigPercentage) : "0",
          payFrequency: contract.payFrequency || "MONTHLY",
          payGradeId: contract.payGradeId || "",
        });
      }
    } else {
      setSelectedEmployeeId(null);
      setFormData({
        // Blank by default: the server hands out the next number in the company's
        // scheme on hire, so the old EMP-<timestamp> filler is no longer needed.
        firstName: "", lastName: "", employeeNumber: "",
        nationalId: "", email: "", phone: "", bankName: "", bankBranch: "",
        bankAccountNumber: "", ecocashNumber: "", title: "", dateOfBirth: "",
        gender: "", maritalStatus: "", physicalAddress: "", postalAddress: "", 
        nextOfKinName: "", nextOfKinRelationship: "", nextOfKinPhone: "", nextOfKinAddress: "",
        emergencyContactName: "", emergencyContactPhone: "", emergencyContactRelation: "",
        terminationType: "", terminationReason: ""
      });
      setStatutoryData({ nationalId: "", nssaNumber: "", employeeBpNumber: "", zimraTaxNumber: "" });
      setContractData({
        contractType: "PERMANENT", startDate: new Date().toISOString().slice(0, 10), endDate: "",
        probationEndDate: "",
        baseSalary: "0", currency: "USD", usdPercentage: "100", zigPercentage: "0", payFrequency: "MONTHLY", payGradeId: "",
      });
    }
    setIsEmployeeModalOpen(true);
  };

  const filteredEmployees = employees.filter((emp: any) => matchesEmployeeSearch(emp, search));
  const filteredEmployeesPage = useListPagination(filteredEmployees, [companyId, search]);

  // Compact staff-file verdict for a row, straight from the summary's fileStatus.
  // Severity order: expired first, then missing required, then expiring, then green.
  const renderFileBadge = (fileStatus: any) => {
    if (!fileStatus) return null;
    if (fileStatus.expired?.length > 0) {
      return <Badge variant="destructive">{fileStatus.expired.length} expired</Badge>;
    }
    if (fileStatus.missing?.length > 0) {
      return (
        <Badge variant="outline" className="border-amber-300 text-amber-700 dark:border-amber-900/60 dark:text-amber-400">
          {fileStatus.missing.length} missing
        </Badge>
      );
    }
    if (fileStatus.expiring?.length > 0) {
      return (
        <Badge variant="secondary" className="bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
          {fileStatus.expiring.length} expiring
        </Badge>
      );
    }
    return (
      <Badge variant="secondary" className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
        File complete
      </Badge>
    );
  };

  return (
    <HRLayout>
      <div className="flex flex-col gap-6">
        {importResult && (
          <div className={`rounded-lg border px-4 py-3 text-sm ${
            importResult.errors > 0
              ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-300"
              : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-300"
          }`}>
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="font-semibold">
                  {importResult.total} rows: {importResult.imported} imported, {importResult.updated} updated, {importResult.errors} failed
                </div>
                {importResult.errors > 0 && (
                  <ul className="list-disc list-inside space-y-0.5 text-xs max-h-40 overflow-y-auto">
                    {importResult.report.filter((r: any) => r.status === "ERROR").slice(0, 20).map((r: any, i: number) => (
                      <li key={i} className="text-amber-700 dark:text-amber-400">
                        Row {r.rowNumber}: {r.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0 shrink-0" onClick={() => setImportResult(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Employee Directory</h1>
            <p className="text-sm text-slate-500 mt-1">Manage personnel, contracts, and banking details</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => openEmployeeModal()}
              className="order-first w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white gap-2 shadow-md sm:order-none sm:w-auto"
            >
              <Plus className="h-4 w-4" /> Create Employee
            </Button>
            {isHrOnly && <Button asChild variant="outline"><Link href="/hr/people?tab=contracts">Employee records</Link></Button>}
            {isHrOnly && <Button asChild variant="outline"><Link href="/hr/employees/registration">Statutory registration</Link></Button>}
            <Button variant="outline" className="gap-2" onClick={handleExport} aria-label="Export employees as CSV">
              <Download className="h-4 w-4" /> <span className="hidden sm:inline">Export CSV</span>
            </Button>
            <div>
              <input
                type="file"
                accept=".csv"
                id="csv-upload"
                className="hidden"
                disabled={importEmployeesMutation.isPending}
                onChange={handleFileUpload}
              />
              <Button
                variant="outline"
                className={cn("gap-2", importEmployeesMutation.isPending && "pointer-events-none opacity-60")}
                asChild
                aria-label="Import employees from CSV"
                aria-disabled={importEmployeesMutation.isPending}
              >
                <label htmlFor="csv-upload" className="cursor-pointer">
                  {importEmployeesMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  <span className="hidden sm:inline">Import CSV</span>
                </label>
              </Button>
            </div>
            {canApprovePayroll && (
              <Button variant="outline" className="gap-2" onClick={() => setIsSettingsDialogOpen(true)} aria-label="File and numbering settings">
                <FolderCog className="h-4 w-4" /> <span className="hidden lg:inline">File & numbering settings</span>
              </Button>
            )}
            {canManagePayroll && (
              <Button variant="outline" className="gap-2" onClick={() => setIsElementRulesOpen(true)} aria-label={`Bulk pay items (${selectedEmployeeIds.length} selected)`}>
                <BadgeDollarSign className="h-4 w-4" />
                <span className="hidden lg:inline">Bulk pay items{selectedEmployeeIds.length ? ` (${selectedEmployeeIds.length})` : ""}</span>
              </Button>
            )}
          </div>
        </div>

      <Dialog open={isEmployeeModalOpen} onOpenChange={setIsEmployeeModalOpen}>
        <DialogContent className="sm:max-w-[760px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedEmployeeId ? "Edit Employee Details" : "Create Employee"}</DialogTitle>
            <DialogDescription>
              {selectedEmployeeId
                ? "Update comprehensive personnel records and contact details."
                : "Work through the steps below. Required fields are checked before you continue."}
            </DialogDescription>
          </DialogHeader>

          {!selectedEmployeeId && (
            <nav aria-label="Create employee steps" className="rounded-lg border border-blue-100 bg-blue-50/60 p-3 dark:border-blue-900/40 dark:bg-blue-950/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                  Step {wizardStep + 1} of {EMPLOYEE_STEPS.length}: {EMPLOYEE_STEPS[wizardStep].label}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">You can go back, but forward steps need validation.</p>
              </div>
              <ol className="mt-3 grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {EMPLOYEE_STEPS.map((step, index) => (
                  <li key={step.id}>
                    <button
                      type="button"
                      disabled={index > wizardStep}
                      onClick={() => {
                        setWizardStep(index);
                        setActiveTab(EMPLOYEE_STEPS[index].id);
                      }}
                      aria-current={index === wizardStep ? "step" : undefined}
                      aria-label={`Step ${index + 1}: ${step.label}`}
                      className={cn(
                        "flex w-full flex-col items-center gap-1 rounded-md px-1 py-2 text-[10px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                        index === wizardStep
                          ? "bg-blue-600 text-white"
                          : index < wizardStep
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"
                            : "bg-white text-slate-400 dark:bg-slate-900 dark:text-slate-500"
                      )}
                    >
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-current text-[10px]">
                        {index < wizardStep ? <Check className="h-3 w-3" /> : index + 1}
                      </span>
                      <span className="truncate">{step.label}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          <form onSubmit={handleSaveEmployee} className="space-y-4 pt-2">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className={cn("grid w-full grid-cols-6 h-auto py-1", !selectedEmployeeId && "hidden")}>
                <TabsTrigger value="personal" className="text-xs">Personal</TabsTrigger>
                <TabsTrigger value="contact" className="text-xs">Contact</TabsTrigger>
                <TabsTrigger value="kin" className="text-xs">Next of Kin</TabsTrigger>
                <TabsTrigger value="banking" className="text-xs">Banking</TabsTrigger>
                <TabsTrigger value="statutory" className="text-xs">Statutory</TabsTrigger>
                <TabsTrigger value="salary" className="text-xs">Contract</TabsTrigger>
              </TabsList>
              
              <TabsContent value="personal" className="space-y-4 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label>Title</Label>
                    <Select value={formData.title || ""} onValueChange={(v) => setFormData({...formData, title: v})}>
                      <SelectTrigger><SelectValue placeholder="Title" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Mr">Mr</SelectItem>
                        <SelectItem value="Mrs">Mrs</SelectItem>
                        <SelectItem value="Ms">Ms</SelectItem>
                        <SelectItem value="Miss">Miss</SelectItem>
                        <SelectItem value="Dr">Dr</SelectItem>
                        <SelectItem value="Prof">Prof</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2 md:col-span-3">
                    <Label htmlFor="employee-number">Employee Number</Label>
                    <Input
                      id="employee-number"
                      disabled={!!selectedEmployeeId}
                      value={formData.employeeNumber}
                      onChange={(e) => setFormData({...formData, employeeNumber: e.target.value.toUpperCase()})}
                      placeholder={nextStaffPreview ? `Blank = next in scheme (${nextStaffPreview})` : "Leave blank to auto-assign"}
                      aria-describedby={selectedEmployeeId ? "employee-number-help" : "employee-number-help employee-number-status"}
                      aria-invalid={!!normalizedEmployeeNumber && (!employeeNumberFormatValid || numberCheckFailed || numberCheck?.available === false)}
                      className={cn(
                        "bg-slate-50 dark:bg-slate-900",
                        !!normalizedEmployeeNumber && (!employeeNumberFormatValid || numberCheckFailed || numberCheck?.available === false) && "border-red-400 focus-visible:ring-red-400"
                      )}
                    />
                    <p id="employee-number-help" className="text-xs text-slate-500">
                      Printed on ZIMRA reports. Leave blank to use your company's next number
                      {nextStaffPreview ? <> (<span className="font-mono font-semibold">{nextStaffPreview}</span>)</> : "."}
                      {" "}Typed numbers are capitalised and checked for duplicates.
                    </p>
                    {!selectedEmployeeId && (
                      <p
                        id="employee-number-status"
                        role="status"
                        aria-live="polite"
                        className={cn(
                          "flex items-center gap-1.5 text-xs",
                          normalizedEmployeeNumber && (!employeeNumberFormatValid || numberCheckFailed || numberCheck?.available === false)
                            ? "text-red-600 dark:text-red-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        )}
                      >
                        {normalizedEmployeeNumber && isCheckingNumber ? (
                          <><Loader2 className="h-3 w-3 animate-spin" /> Checking availability…</>
                        ) : normalizedEmployeeNumber && !employeeNumberFormatValid ? (
                          <><AlertCircle className="h-3 w-3" /> Use 2-30 letters, numbers, hyphens or slashes.</>
                        ) : normalizedEmployeeNumber && numberCheckFailed ? (
                          <>
                            <AlertCircle className="h-3 w-3" /> Could not check availability.
                            <button
                              type="button"
                              onClick={() => refetchNumberCheck()}
                              className="font-semibold underline underline-offset-2"
                            >
                              Retry
                            </button>
                          </>
                        ) : normalizedEmployeeNumber && numberCheck?.available === false ? (
                          <><AlertCircle className="h-3 w-3" /> {numberCheck.reason === "taken" ? `Already used by ${numberCheck.employeeName || "another employee"}.` : "This number is not valid."}</>
                        ) : normalizedEmployeeNumber ? (
                          <><Check className="h-3 w-3" /> Available</>
                        ) : (
                          <><Check className="h-3 w-3" /> {nextStaffPreview ? `Auto-assign ${nextStaffPreview}` : "Auto-assigned on save"}</>
                        )}
                      </p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>First Name</Label>
                    <Input required value={formData.firstName} onChange={(e) => setFormData({...formData, firstName: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Last Name</Label>
                    <Input required value={formData.lastName} onChange={(e) => setFormData({...formData, lastName: e.target.value})} />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Date of Birth</Label>
                    <Input type="date" value={formData.dateOfBirth?.split('T')[0] || ""} onChange={(e) => setFormData({...formData, dateOfBirth: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Gender</Label>
                    <Select value={formData.gender || ""} onValueChange={(v) => setFormData({...formData, gender: v})}>
                      <SelectTrigger><SelectValue placeholder="Gender" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MALE">Male</SelectItem>
                        <SelectItem value="FEMALE">Female</SelectItem>
                        <SelectItem value="OTHER">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </TabsContent>
              
              <TabsContent value="contact" className="space-y-4 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Email Address</Label>
                    <Input type="email" value={formData.email || ""} onChange={(e) => setFormData({...formData, email: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Phone Number</Label>
                    <Input value={formData.phone || ""} onChange={(e) => setFormData({...formData, phone: e.target.value})} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Physical Address</Label>
                  <Input placeholder="House #, Street, Suburb, City" value={formData.physicalAddress || ""} onChange={(e) => setFormData({...formData, physicalAddress: e.target.value})} />
                </div>
              </TabsContent>
              
              <TabsContent value="kin" className="space-y-4 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Next of Kin Name</Label>
                    <Input value={formData.nextOfKinName || ""} onChange={(e) => setFormData({...formData, nextOfKinName: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Relationship</Label>
                    <Input placeholder="e.g. Spouse, Sibling" value={formData.nextOfKinRelationship || ""} onChange={(e) => setFormData({...formData, nextOfKinRelationship: e.target.value})} />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Next of Kin Phone</Label>
                    <Input value={formData.nextOfKinPhone || ""} onChange={(e) => setFormData({...formData, nextOfKinPhone: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Next of Kin Address</Label>
                    <Input value={formData.nextOfKinAddress || ""} onChange={(e) => setFormData({...formData, nextOfKinAddress: e.target.value})} />
                  </div>
                </div>
              </TabsContent>
              
              <TabsContent value="banking" className="space-y-4 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Bank Name</Label>
                    <Input placeholder="e.g. CABS, FBC" value={formData.bankName || ""} onChange={(e) => setFormData({...formData, bankName: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Branch Code</Label>
                    <Input placeholder="e.g. 112233" value={formData.bankBranch || ""} onChange={(e) => setFormData({...formData, bankBranch: e.target.value})} />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Account Number</Label>
                    <Input value={formData.bankAccountNumber || ""} onChange={(e) => setFormData({...formData, bankAccountNumber: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Ecocash Number</Label>
                    <Input value={formData.ecocashNumber || ""} onChange={(e) => setFormData({...formData, ecocashNumber: e.target.value})} placeholder="077..." />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="statutory" className="space-y-4 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="national-id">National ID Number *</Label>
                    <Input id="national-id" required value={statutoryData.nationalId} onChange={(e) => setStatutoryData({...statutoryData, nationalId: e.target.value})} placeholder="12-345678X90" aria-describedby="national-id-help" />
                    <p id="national-id-help" className="text-xs text-slate-500">Required for payroll and ZIMRA statutory submissions.</p>
                  </div>
                  <div className="space-y-2">
                    <Label>NSSA Number</Label>
                    <Input value={statutoryData.nssaNumber} onChange={(e) => setStatutoryData({...statutoryData, nssaNumber: e.target.value})} placeholder="NSSA ID" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="tax-number">{fa.authorityShortName} Tax Number</Label>
                    <Input id="tax-number" value={statutoryData.zimraTaxNumber} onChange={(e) => setStatutoryData({...statutoryData, zimraTaxNumber: e.target.value})} placeholder="BP Number" aria-describedby="tax-number-help" />
                    <p id="tax-number-help" className="text-xs text-slate-500">Required before P2, P6 or ITF16 reports can be submitted.</p>
                  </div>
              <div className="space-y-2"><Label>Employee BP number</Label><Input maxLength={32} value={statutoryData.employeeBpNumber} onChange={e=>setStatutoryData({...statutoryData,employeeBpNumber:e.target.value})}/></div>
                </div>
                {selectedEmployeeId && (
                  <div className="border-t border-slate-200 dark:border-slate-700 pt-4 mt-4">
                    <h4 className="text-sm font-semibold text-slate-600 dark:text-slate-400 mb-3">Termination Details</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Termination Type</Label>
                        <Select value={formData.terminationType || ""} onValueChange={(v) => setFormData({...formData, terminationType: v})}>
                          <SelectTrigger><SelectValue placeholder="Select type (if applicable)" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="RESIGNATION">Resignation</SelectItem>
                            <SelectItem value="DISMISSAL">Dismissal</SelectItem>
                            <SelectItem value="RETRENCHMENT">Retrenchment</SelectItem>
                            <SelectItem value="CONTRACT_EXPIRY">Contract Expiry</SelectItem>
                            <SelectItem value="DEATH">Death</SelectItem>
                            <SelectItem value="OTHER">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Termination Reason</Label>
                        <Input placeholder="Reason for termination" value={formData.terminationReason || ""} onChange={(e) => setFormData({...formData, terminationReason: e.target.value})} />
                      </div>
                    </div>
                  </div>
                )}
              </TabsContent>
              
              <TabsContent value="salary" className="space-y-4 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Contract Type</Label>
                    <Select 
                      value={contractData.contractType} 
                      onValueChange={(v) => setContractData({...contractData, contractType: v})}
                    >
                      <SelectTrigger><SelectValue placeholder="Contract type" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PERMANENT">Permanent</SelectItem>
                        <SelectItem value="FIXED_TERM">Fixed Term</SelectItem>
                        <SelectItem value="CASUAL">Casual</SelectItem>
                        <SelectItem value="PROBATIONARY">Probationary</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Base Currency</Label>
                    <Select 
                      value={contractData.currency} 
                      onValueChange={(v) => setContractData({...contractData, currency: v})}
                    >
                      <SelectTrigger><SelectValue placeholder="Currency" /></SelectTrigger>
                      <SelectContent>
                        {contractCurrencies.map((code) => (
                          <SelectItem key={code} value={code}>{code === "SPLIT" ? "SPLIT (USD/ZiG)" : code}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Base Salary</Label>
                    <Input type="number" step="0.01" value={contractData.baseSalary} onChange={(e) => setContractData({...contractData, baseSalary: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Pay Grade</Label>
                    <Select
                      value={contractData.payGradeId === "" ? "none" : String(contractData.payGradeId)}
                      onValueChange={(v) => setContractData({...contractData, payGradeId: v === "none" ? "" : v})}
                    >
                      <SelectTrigger><SelectValue placeholder="Select pay grade" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No Pay Grade (Custom)</SelectItem>
                        {payGrades.map((grade: any) => (
                          <SelectItem key={grade.id} value={String(grade.id)}>
                            {grade.code} - {grade.name} ({grade.currency})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {contractData.currency === "SPLIT" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-100 dark:border-slate-800">
                    <div className="space-y-2">
                      <Label className="text-xs">USD %</Label>
                      <Input type="number" min="0" max="100" step="0.01" value={contractData.usdPercentage} onChange={(e) => setContractData({...contractData, usdPercentage: e.target.value})} className="h-8" />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs">ZiG %</Label>
                      <Input type="number" min="0" max="100" step="0.01" value={contractData.zigPercentage} onChange={(e) => setContractData({...contractData, zigPercentage: e.target.value})} className="h-8" />
                    </div>
                  </div>
                )}
              </TabsContent>
              {!selectedEmployeeId && <TabsContent value="review" className="space-y-4">
                <div><h3 className="text-lg font-semibold">Review employee</h3>
                <p className="text-sm text-muted-foreground">Nothing has been saved. Check these details before creating the employee.</p></div>
                <dl className="divide-y rounded-xl border px-4">
                {[
                  [0,"Employee", [formData.firstName,formData.lastName].join(" ")+" · "+(formData.employeeNumber||"Automatic number")],
                  [1,"Contact", [formData.email,formData.phone].filter(Boolean).join(" · ")],
                  [2,"Next of kin",formData.nextOfKinName],
                  [3,"Bank", [formData.bankName,formData.bankAccountNumber && "•••• "+String(formData.bankAccountNumber).slice(-4)].filter(Boolean).join(" · ")],
                  [4,"Registration",[statutoryData.zimraTaxNumber?"TIN recorded":"TIN missing",statutoryData.nssaNumber?"NSSA recorded":"NSSA missing"].join(" · ")],
                  [5,"Contract",[contractData.contractType,contractData.payFrequency,contractData.currency,Number(contractData.baseSalary).toFixed(2),contractData.currency==="SPLIT"?contractData.usdPercentage+"% USD / "+contractData.zigPercentage+"% ZiG":""].filter(Boolean).join(" · ")]
                ].map(([index,label,value])=><div key={String(label)} className="flex flex-wrap gap-2 py-3 text-sm items-center">
                  <dt className="w-28 text-muted-foreground">{label}</dt><dd className="flex-1 break-words font-medium">{value||"Not provided"}</dd>
                  <Button type="button" variant="ghost" size="sm" aria-label={"Edit "+label} onClick={()=>goToWizardStep(Number(index))}>Edit</Button>
                </div>)}</dl>
                {Number(contractData.baseSalary)===0&&<p role="alert" className="text-sm text-amber-800">Base salary is zero. Confirm this is intentional before creating an active employee.</p>}
              </TabsContent>}
            </Tabs>
            <div className="flex flex-col gap-3 pt-4 border-t border-slate-100 sm:flex-row sm:items-center sm:justify-between">
              {selectedEmployeeId ? (
                <>
                  <Button type="button" variant="outline" onClick={() => setIsEmployeeModalOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={updateEmployeeMutation.isPending} className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md">
                    {updateEmployeeMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Save Changes
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="outline" onClick={() => setIsEmployeeModalOpen(false)}>Cancel</Button>
                  <div className="flex flex-wrap gap-2">
                    {wizardStep > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          const previous = wizardStep - 1;
                          setWizardStep(previous);
                          setActiveTab(EMPLOYEE_STEPS[previous].id);
                        }}
                      >
                        <ChevronLeft className="mr-2 h-4 w-4" /> Back
                      </Button>
                    )}
                    {wizardStep < EMPLOYEE_STEPS.length - 1 ? (
                      <Button key="next-step" type="button" onClick={(event) => { event.preventDefault(); goToWizardStep(wizardStep + 1); }}>
                        Next: {EMPLOYEE_STEPS[wizardStep + 1].label} <ChevronRight className="ml-2 h-4 w-4" />
                      </Button>
                    ) : (
                      <Button key="create-employee" type="submit" disabled={createEmployeeMutation.isPending} className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md">
                        {createEmployeeMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Create Employee
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isContractModalOpen} onOpenChange={setIsContractModalOpen}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Manage Employee Contract</DialogTitle>
              <DialogDescription>
                Set base salary, currency splits, and contract type.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleUpdateContract} className="space-y-4 pt-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Contract Type</Label>
                  <Select 
                    value={contractData.contractType} 
                    onValueChange={(v) => setContractData({...contractData, contractType: v})}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select contract type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PERMANENT">Permanent</SelectItem>
                      <SelectItem value="FIXED_TERM">Fixed Term</SelectItem>
                      <SelectItem value="CASUAL">Casual</SelectItem>
                      <SelectItem value="PROBATIONARY">Probationary</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Base Currency</Label>
                  <Select 
                    value={contractData.currency} 
                    onValueChange={(v) => setContractData({...contractData, currency: v})}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select base currency" />
                    </SelectTrigger>
                    <SelectContent>
                      {contractCurrencies.map((code) => (
                        <SelectItem key={code} value={code}>{code === "SPLIT" ? "SPLIT (USD/ZiG)" : code}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Base Salary</Label>
                  <Input type="number" step="0.01" required value={contractData.baseSalary} onChange={(e) => setContractData({...contractData, baseSalary: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <Label>Pay Frequency</Label>
                  <Select
                    value={contractData.payFrequency || "MONTHLY"}
                    onValueChange={(v) => setContractData({...contractData, payFrequency: v})}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select pay frequency" />
                    </SelectTrigger>
                    <SelectContent>
                      {PAY_FREQUENCIES.map((freq) => (
                        <SelectItem key={freq} value={freq}>
                          {freq.charAt(0) + freq.slice(1).toLowerCase()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Pay Grade</Label>
                  <Select
                    value={contractData.payGradeId === "" ? "none" : String(contractData.payGradeId)}
                    onValueChange={(v) => setContractData({...contractData, payGradeId: v === "none" ? "" : v})}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select pay grade" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No Pay Grade (Custom)</SelectItem>
                      {payGrades.map((grade: any) => (
                        <SelectItem key={grade.id} value={String(grade.id)}>
                          {grade.code} - {grade.name} ({grade.currency})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {contractData.currency === "SPLIT" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-100 dark:border-slate-800">
                  <div className="space-y-2">
                    <Label className="text-xs">USD %</Label>
                    <Input type="number" min="0" max="100" step="0.01" value={contractData.usdPercentage} onChange={(e) => setContractData({...contractData, usdPercentage: e.target.value})} className="h-8" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">ZiG %</Label>
                    <Input type="number" min="0" max="100" step="0.01" value={contractData.zigPercentage} onChange={(e) => setContractData({...contractData, zigPercentage: e.target.value})} className="h-8" />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Start Date</Label>
                  <Input type="date" required value={contractData.startDate} onChange={(e) => setContractData({...contractData, startDate: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <Label>End Date</Label>
                  <Input type="date" value={contractData.endDate} onChange={(e) => setContractData({...contractData, endDate: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <Label>Probation End Date</Label>
                  <Input type="date" value={contractData.probationEndDate || ""} onChange={(e) => setContractData({...contractData, probationEndDate: e.target.value})} />
                  <p className="text-xs text-slate-500">Common practice: 3 months (max 6 months)</p>
                </div>
              </div>

              <Button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700 mt-4" disabled={updateContractMutation.isPending}>
                {updateContractMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Save Contract"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>

        <Card className="border-slate-200/60 shadow-sm bg-white/50 dark:bg-slate-950/50 backdrop-blur-sm">
          <CardContent className="p-0">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-4 bg-slate-50/50 dark:bg-slate-900/20 rounded-t-xl">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Search employees..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 focus-visible:ring-blue-500"
                />
              </div>
            </div>

            <div className="relative w-full overflow-auto">
              <Table>
                <TableHeader className="bg-slate-50 dark:bg-slate-900/50">
                  <TableRow className="hover:bg-transparent">
                    {canManagePayroll && (
                      <TableHead className="w-10">
                        <Checkbox
                          checked={filteredEmployees.length > 0 && filteredEmployees.every((e: any) => selectedEmployeeIds.includes(e.id))}
                          onCheckedChange={(checked) =>
                            setSelectedEmployeeIds(checked ? filteredEmployees.map((e: any) => e.id) : [])
                          }
                          aria-label="Select all employees"
                        />
                      </TableHead>
                    )}
                    <TableHead>Employee</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Role & Branch</TableHead>
                    <TableHead>Contract</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={canManagePayroll ? 7 : 6} className="h-48 text-center">
                        <LoadingRows rows={4} />
                      </TableCell>
                    </TableRow>
                  ) : filteredEmployees.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={canManagePayroll ? 7 : 6} className="h-48 text-center text-slate-500">
                        No employees found matching your search.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredEmployeesPage.rows.map((employee: any) => (
                      <TableRow key={employee.id} className="group hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                        {canManagePayroll && (
                          <TableCell>
                            <Checkbox
                              checked={selectedEmployeeIds.includes(employee.id)}
                              onCheckedChange={(checked) =>
                                setSelectedEmployeeIds((prev) =>
                                  checked ? Array.from(new Set([...prev, employee.id])) : prev.filter((id) => id !== employee.id)
                                )
                              }
                              aria-label={`Select ${employee.firstName} ${employee.lastName}`}
                            />
                          </TableCell>
                        )}
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-full bg-gradient-to-br from-blue-100 to-indigo-100 dark:from-blue-900/40 dark:to-indigo-900/40 flex items-center justify-center text-blue-700 dark:text-blue-400 font-semibold shadow-inner">
                              {employee.firstName.charAt(0)}{employee.lastName.charAt(0)}
                            </div>
                            <div>
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {employee.firstName} {employee.lastName}
                              </div>
                              <div className="text-xs text-slate-500">
                                {employee.employeeNumber}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-400">
                            {employee.email && (
                              <div className="flex items-center gap-1.5">
                                <Mail className="h-3 w-3" />
                                {employee.email}
                              </div>
                            )}
                            {employee.phone && (
                              <div className="flex items-center gap-1.5">
                                <Phone className="h-3 w-3" />
                                {employee.phone}
                              </div>
                            )}
                            {employee.physicalAddress && (
                              <div className="text-xs text-slate-500 mt-1 line-clamp-1" title={employee.physicalAddress}>
                                {employee.physicalAddress}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                              <Briefcase className="h-3.5 w-3.5 text-indigo-500" />
                              {employee.position?.title || "No Position"}
                            </div>
                            <div className="text-xs text-slate-500">
                              {employee.department?.name || "No Department"}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            {employee.contracts?.[0] ? (
                              <>
                                <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
                                  {money(employee.contracts[0].baseSalary, employee.contracts[0].currency)}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {employee.contracts[0].contractType}
                                </div>
                                {employee.contracts[0].payGradeId && (
                                  <div className="text-xs text-indigo-500 dark:text-indigo-400 mt-1 font-medium">
                                    Grade: {payGrades.find(g => g.id === employee.contracts[0].payGradeId)?.code || `ID:${employee.contracts[0].payGradeId}`}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-xs text-slate-400 italic">No Contract</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-1.5">
                            <Badge 
                              variant="secondary"
                              className={
                                employee.status === "ACTIVE" 
                                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 hover:bg-emerald-200"
                                  : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400"
                              }
                            >
                              {employee.status}
                            </Badge>
                            {fileStatusById.has(employee.id) && (
                              <button
                                type="button"
                                className="cursor-pointer"
                                title="Open this employee's staff file"
                                onClick={() => setStaffFileModal({ employee, open: true })}
                              >
                                {renderFileBadge(fileStatusById.get(employee.id))}
                              </button>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" className="h-8 w-8 p-0">
                                <span className="sr-only">Open menu</span>
                                <MoreVertical className="h-4 w-4 text-slate-500" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-[210px]">
                              <DropdownMenuLabel>Actions</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="cursor-pointer font-medium" onSelect={() => openEmployeeModal(employee)}>
                                Edit Employee Details
                              </DropdownMenuItem>
                              <DropdownMenuItem asChild>
                                <Link href={`/hr/setup?tab=credits&employeeId=${employee.id}`}>Tax credit claims</Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem className="cursor-pointer text-sky-600 dark:text-sky-400" onSelect={() => setStaffFileModal({ employee, open: true })}>
                                <FileCheck className="mr-2 h-4 w-4" /> Staff file
                              </DropdownMenuItem>
                              <DropdownMenuItem className="cursor-pointer text-amber-600 dark:text-amber-400" onSelect={() => openSalaryChangeModal(employee)}>
                                <BadgeDollarSign className="mr-2 h-4 w-4" /> Request Salary Change
                              </DropdownMenuItem>
                              <DropdownMenuItem className="cursor-pointer text-emerald-600 dark:text-emerald-400" onSelect={() => openRecurringModal(employee)}>
                                <Wallet className="mr-2 h-4 w-4" /> Incomes & Deductions
                              </DropdownMenuItem>
                              <DropdownMenuItem className="cursor-pointer text-indigo-600 dark:text-indigo-400" onSelect={() => setTimelineModal({ employee, open: true })}>
                                <History className="mr-2 h-4 w-4" /> View Timeline
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            <ListPagination {...filteredEmployeesPage.controls} />
          </CardContent>
        </Card>

        {/* SALARY CHANGE MODAL */}
        <Dialog open={salaryModal.open} onOpenChange={(open) => setSalaryModal((s) => ({ ...s, open }))}>
          <DialogContent className="sm:max-w-[480px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BadgeDollarSign className="h-5 w-5 text-amber-500" />
                Request Salary Change
              </DialogTitle>
              <DialogDescription>
                {salaryModal.employee?.firstName} {salaryModal.employee?.lastName} — current{" "}
                {money(salaryModal.employee?.contracts?.[0]?.baseSalary, salaryModal.employee?.contracts?.[0]?.currency)}
                . An approver must confirm the change before it applies to the contract.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={submitSalaryChange} className="space-y-4 pt-2">
              <div className="space-y-2">
                <Label>New Base Salary</Label>
                <Input
                  type="number"
                  step="0.01"
                  required
                  value={salaryForm.newBaseSalary}
                  onChange={(e) => setSalaryForm((f) => ({ ...f, newBaseSalary: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Effective Date</Label>
                <Input
                  type="date"
                  required
                  value={salaryForm.effectiveDate}
                  onChange={(e) => setSalaryForm((f) => ({ ...f, effectiveDate: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Reason</Label>
                <Input
                  required
                  minLength={3}
                  placeholder="e.g. Annual review / promotion to Senior Accountant"
                  value={salaryForm.reason}
                  onChange={(e) => setSalaryForm((f) => ({ ...f, reason: e.target.value }))}
                />
              </div>

              {salaryHistory.length > 0 && (
                <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-500 uppercase">Recent changes</div>
                  {salaryHistory.slice(0, 5).map((c: any) => (
                    <div key={c.id} className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">
                        {new Date(c.createdAt).toLocaleDateString()} — {money(c.previousBaseSalary, c.currency)} → {money(c.newBaseSalary, c.currency)}
                      </span>
                      <Badge variant="secondary" className={c.status === "APPROVED" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" : c.status === "REJECTED" ? "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}>
                        {c.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setSalaryModal((s) => ({ ...s, open: false }))}>Cancel</Button>
                <Button type="submit" disabled={salaryChangeMutation.isPending} className="bg-amber-600 hover:bg-amber-700 text-white gap-2">
                  {salaryChangeMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Submit for Approval
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* EMPLOYEE TIMELINE MODAL */}
        <Dialog open={timelineModal.open} onOpenChange={(open) => setTimelineModal((s) => ({ ...s, open }))}>
          <DialogContent className="sm:max-w-[640px] max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <History className="h-5 w-5 text-indigo-500" />
                {timelineModal.employee?.firstName} {timelineModal.employee?.lastName} — Timeline
              </DialogTitle>
              <DialogDescription>
                What we knew about this employee at any point in time. History is never overwritten.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 pt-2">
              {!timelineData ? (
                <div className="h-32 flex items-center justify-center">
                  <LoadingRows rows={4} />
                </div>
              ) : timelineData.events?.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">No recorded history events yet.</p>
              ) : (
                <div className="relative pl-6">
                  <div className="absolute left-2 top-1 bottom-1 w-px bg-slate-200 dark:bg-slate-700" />
                  {timelineData.events?.map((ev: any, i: number) => (
                    <div key={i} className="relative pb-5 pl-2">
                      <span className="absolute -left-4 top-1 h-3 w-3 rounded-full border-2 border-white dark:border-slate-900 bg-indigo-500" />
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-slate-400">
                          {new Date(ev.date + "T00:00:00").toLocaleDateString()}
                        </span>
                        {ev.effectiveTo && (
                          <span className="text-[10px] text-slate-400">
                            until {new Date(ev.effectiveTo + "T00:00:00").toLocaleDateString()}
                          </span>
                        )}
                        <Badge variant="outline" className="text-[10px]">
                          {ev.type}
                        </Badge>
                      </div>
                      <div className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-100">{ev.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{ev.description}</div>
                      {ev.reason && <div className="text-xs text-slate-400 mt-0.5">Reason: {ev.reason}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
        <Dialog open={isStatutoryModalOpen} onOpenChange={setIsStatutoryModalOpen}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Statutory Settings</DialogTitle>
              <DialogDescription>
                Configure {fa.authorityShortName} and NSSA details for this employee.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleUpdateStatutory} className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label>National ID</Label>
                <Input value={statutoryData.nationalId} onChange={(e) => setStatutoryData({...statutoryData, nationalId: e.target.value})} required />
              </div>
              <div className="space-y-2">
                <Label>{fa.authorityShortName} Tax Number</Label>
                <Input value={statutoryData.zimraTaxNumber} onChange={(e) => setStatutoryData({...statutoryData, zimraTaxNumber: e.target.value})} placeholder="e.g. 020000000" />
              </div>
              <div className="space-y-2"><Label>Employee BP number</Label><Input maxLength={32} value={statutoryData.employeeBpNumber} onChange={e=>setStatutoryData({...statutoryData,employeeBpNumber:e.target.value})}/></div>
              <div className="space-y-2">
                <Label>NSSA Number</Label>
                <Input value={statutoryData.nssaNumber} onChange={(e) => setStatutoryData({...statutoryData, nssaNumber: e.target.value})} />
              </div>
              <Button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700 mt-4" disabled={updateEmployeeMutation.isPending}>
                {updateEmployeeMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Save Statutory Settings"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>

        {/* RECURRING ITEMS MODAL */}
        <Dialog open={isRecurringModalOpen} onOpenChange={setIsRecurringModalOpen}>
          <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Employee Incomes & Deductions</DialogTitle>
              <DialogDescription>
                Personal recurring items plus company-wide rules that currently apply to this employee.
              </DialogDescription>
            </DialogHeader>
            
            <div className="grid md:grid-cols-2 gap-6 mt-4">
              <div className="space-y-4">
                <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                  <h3 className="text-sm font-semibold mb-3 flex items-center"><Plus className="w-4 h-4 mr-2 text-emerald-500" /> Add New Item</h3>
                  <form onSubmit={handleAddRecurringItem} className="space-y-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Type</Label>
                      <Select 
                        value={newRecurringItem.type} 
                        onValueChange={(v) => setNewRecurringItem({...newRecurringItem, type: v})}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select item type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALLOWANCE">Allowance (Income)</SelectItem>
                          <SelectItem value="DEDUCTION">Deduction</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Name</Label>
                      <Input className="h-8" required value={newRecurringItem.name} onChange={(e) => setNewRecurringItem({...newRecurringItem, name: e.target.value})} placeholder="e.g. Transport Allowance" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Amount per period</Label>
                      <select aria-label="Recurring item currency" className="w-full h-9 rounded-md border bg-background text-sm" required value={newRecurringItem.currency} onChange={e=>setNewRecurringItem({...newRecurringItem,currency:e.target.value})}>
                        <option value="">Select currency</option>
                        {contractCurrencies.filter(c=>c!=="SPLIT").map(c=><option key={c} value={c}>{c}{c==="USD"&&contractCurrencies.includes("SPLIT")?" (includes split)":""}</option>)}
                      </select>
                      <Input className="h-8" type="number" min="0" step="0.01" required value={newRecurringItem.amount} onChange={(e) => setNewRecurringItem({...newRecurringItem, amount: e.target.value})} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Start Date</Label>
                      <Input className="h-8" type="date" required value={newRecurringItem.startDate} onChange={(e) => setNewRecurringItem({...newRecurringItem, startDate: e.target.value})} />
                    </div>
                    <label className="flex items-start gap-2 text-sm">
                      {newRecurringItem.type==="ALLOWANCE" ? <>
                        <input type="checkbox" checked={newRecurringItem.isTaxable} onChange={e=>setNewRecurringItem({...newRecurringItem,isTaxable:e.target.checked})}/>
                        Include in taxable pay
                      </> : <>
                        <input type="checkbox" checked={newRecurringItem.isTaxDeductible} onChange={e=>setNewRecurringItem({...newRecurringItem,isTaxDeductible:e.target.checked})}/>
                        Reduce taxable pay before PAYE
                      </>}
                    </label>
                    <p className="text-xs text-muted-foreground">{newRecurringItem.type==="ALLOWANCE" ?
                      (newRecurringItem.isTaxable?"Adds to gross and taxable pay.":"Adds to gross pay only. Confirm the exemption.") :
                      (newRecurringItem.isTaxDeductible?"Reduces taxable pay and take-home pay. Confirm eligibility.":"Reduces take-home pay only. PAYE is unchanged.")}</p>
                    <Button type="submit" className="w-full h-8 text-xs bg-slate-900 dark:bg-slate-100 dark:text-slate-900 mt-2" disabled={addRecurringItemMutation.isPending}>
                      {addRecurringItemMutation.isPending ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : "Add Item"}
                    </Button>
                  </form>
                </div>
              </div>

              <div className="space-y-4">
                <div className="bg-white dark:bg-slate-950 p-0 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col h-full overflow-hidden">
                  <div className="p-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/30">
                    <h3 className="text-sm font-semibold">Effective Items</h3>
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[300px]">
                    {isLoadingRecurring ? (
                      <LoadingRows rows={4} />
                    ) : recurringItems.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-4">No allowances or deductions apply to this employee.</p>
                    ) : (
                      recurringItems.map(item => {
                        const isCompanyRule = item.source === "COMPANY_RULE";
                        const displayValue = item.calculationMethod === "PERCENTAGE"
                          ? `${item.percentageRate}% of basic`
                          : item.currency ? money(item.amount, item.currency) : "Review currency";
                        return (
                          <div key={item.id} className={cn("flex items-center justify-between p-2.5 rounded-lg border text-sm transition-colors", item.isActive ? "border-slate-200 bg-white" : "border-slate-100 bg-slate-50 opacity-60")}>
                            <div>
                              <div className="font-medium flex items-center gap-2">
                                {item.name}
                                <Badge variant="outline" className={item.type === "ALLOWANCE" ? "text-emerald-600 border-emerald-200 bg-emerald-50" : "text-rose-600 border-rose-200 bg-rose-50"}>
                                  {item.type === "ALLOWANCE" ? "+" : "-"}{displayValue}
                                </Badge>
                              </div>
                              <div className="text-[10px] text-slate-500 mt-1 flex flex-wrap gap-2">
                                <span className="font-medium">{isCompanyRule ? "Company rule" : "Personal"}</span>
                                {isCompanyRule && <span>• {item.appliesToAll ? "All employees" : "Selected employees"}</span>}
                                <span>• {item.type==="ALLOWANCE"?(item.isTaxable?"Taxable":"Non-taxable"):(item.isTaxDeductible?"Pre-tax":"Post-tax")}</span>
                                <span>• From {format(new Date(item.startDate), 'MMM yyyy')}</span>
                              </div>
                            </div>
                            {!isCompanyRule && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className={item.isActive ? "text-rose-600 hover:text-rose-700 hover:bg-rose-50" : "text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"}
                                onClick={() => toggleRecurringItemMutation.mutate({ id: item.recurringItemId, isActive: !item.isActive })}
                                disabled={toggleRecurringItemMutation.isPending}
                              >
                                {item.isActive ? "Disable" : "Enable"}
                              </Button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <PayrollSettingsDialog
          companyId={companyId}
          open={isSettingsDialogOpen}
          onOpenChange={setIsSettingsDialogOpen}
        />
        <PayrollElementRulesDialog
          companyId={companyId}
          open={isElementRulesOpen}
          onOpenChange={setIsElementRulesOpen}
          selectedEmployeeIds={selectedEmployeeIds}
        />
        <StaffFileDialog
          companyId={companyId}
          employee={staffFileModal.employee}
          open={staffFileModal.open}
          onOpenChange={(open) => setStaffFileModal((s) => ({ ...s, open }))}
        />
      </div>
    </HRLayout>
  );
}
