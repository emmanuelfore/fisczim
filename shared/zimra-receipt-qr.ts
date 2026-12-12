export function buildZimraReceiptQrUrl(
  qrUrl: string | null | undefined,
  environment: string | null | undefined,
  deviceId: string | number,
  receiptDate: string,
  receiptGlobalNo: number,
  verificationCode: string,
): string {
  const baseUrl = qrUrl?.trim() || (environment === "production"
    ? "https://fdms.zimra.co.zw"
    : "https://fdmstest.zimra.co.zw");
  const [year, month, day] = receiptDate.slice(0, 10).split("-");
  const device = String(deviceId).padStart(10, "0");
  const globalNo = String(receiptGlobalNo).padStart(10, "0");

  return `${baseUrl.replace(/\/+$/, "")}/${device}${day}${month}${year}${globalNo}${verificationCode}`;
}
