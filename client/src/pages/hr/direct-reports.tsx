import { useLocation } from "wouter";
import RegistrationReport from "./registration-report";
import Report from "./report-builder";
import Compliance from "./compliance-report";
const titles: Record<string, string> = {
  nssa: "NSSA contributions",
  salary: "Salary register",
  net: "Net pay schedule",
  deductions: "Deductions register",
  tax: "Tax analysis",
  cost: "Employer cost",
  ytd: "Year-to-date summary",
};
export default function PayrollReportsHub() {
  const [path] = useLocation();
  const key = path.split("/")[3] || "salary";
  if (key === "registrations") return <RegistrationReport />;
  return titles[key] ? (
    <Report key={key} fixed={key} title={titles[key]} />
  ) : (
    <Compliance key={key} />
  );
}
