import {
  getCachedZimraConfig,
  getCachedFiscalSequence,
  cacheFiscalSequence,
  refreshOfflineFiscalCache,
} from "./fiscalStorage";
import { generateOfflineFiscalData, resolveTaxCode } from "./fiscalization-offline";
import { buildZimraReceiptQrUrl } from "../../../shared/zimra-receipt-qr";
import { prepareCanonicalReceiptTaxes } from "../../../shared/zimra-offline-payload";

export async function processOfflineFiscalization(
  companyId: number,
  invoiceData: any,
  currencyCode: string,
  taxInclusive: boolean = true,
  options?: { tryRefresh?: boolean; isOnlineSale?: boolean }
) {
  try {
    let zimraConfig = await getCachedZimraConfig(companyId);
    let fiscalSequence = await getCachedFiscalSequence(companyId);

    if ((!zimraConfig?.zimraPrivateKey || !fiscalSequence) && options?.tryRefresh !== false) {
      const refreshed = await refreshOfflineFiscalCache(companyId).catch(() => null);
      if (refreshed?.config) zimraConfig = refreshed.config;
      if (refreshed?.sequence) fiscalSequence = refreshed.sequence;
    }

    if (zimraConfig?.zimraPrivateKey && fiscalSequence) {
      const nextGlobalNo = fiscalSequence.lastReceiptGlobalNo + 1;
      const nextDailyCount = fiscalSequence.dailyReceiptCount + 1;
      const dateObj = new Date();
      const dateLocal = new Date(dateObj.getTime() - (dateObj.getTimezoneOffset() * 60000));
      const receiptDate = dateLocal.toISOString().slice(0, 19);

      const { receiptTaxes, receiptTotal } = prepareCanonicalReceiptTaxes(
        invoiceData.items || [],
        taxInclusive,
        (zimraConfig as any).applicableTaxes,
      );

            const receiptDataParams = {
        receiptType: "FISCALINVOICE",
        receiptCurrency: currencyCode,
        receiptGlobalNo: nextGlobalNo,
        receiptDate: receiptDate,
        receiptTotal: receiptTotal,
        receiptTaxes,
      };

      const offlineSig = generateOfflineFiscalData({
        receiptData: receiptDataParams,
        previousReceiptHash: fiscalSequence.lastFiscalHash,
        deviceId: zimraConfig.fdmsDeviceId,
        privateKeyPem: zimraConfig.zimraPrivateKey,
      });

      const fiscalDayNo =
        fiscalSequence.currentFiscalDayNo ||
        zimraConfig.currentFiscalDayNo ||
        null;

      const fiscalData = {
        receiptGlobalNo: nextGlobalNo,
        receiptCounter: nextDailyCount,
        fiscalDayNo,
        fiscalSignature: offlineSig.signature,
        receiptDeviceSignature: offlineSig.hash,
        verificationCode: offlineSig.verificationCode,
        qrCodeData: buildZimraReceiptQrUrl(
          zimraConfig.qrUrl,
          zimraConfig.zimraEnvironment,
          zimraConfig.fdmsDeviceId,
          receiptDate,
          nextGlobalNo,
          offlineSig.verificationCode,
        ),
        // Echoed back on the server POST so ZIMRA chain validation uses the
        // exact previous hash / timestamp this receipt was signed against.
        offlinePreviousHash: fiscalSequence.lastFiscalHash || null,
        offlineDate: receiptDate,
        _localSigned: true,
        _offline: !options?.isOnlineSale,
      };

      await cacheFiscalSequence(companyId, {
        ...fiscalSequence,
        lastReceiptGlobalNo: nextGlobalNo,
        dailyReceiptCount: nextDailyCount,
        lastFiscalHash: offlineSig.hash,
        currentFiscalDayNo: fiscalDayNo,
      });

      return fiscalData;
    }

    console.warn(
      "[OfflineFiscal] Missing cached ZIMRA config or fiscal sequence — offline receipt will print without fiscal fields. Open POS while online first."
    );
  } catch (e) {
    console.error("Failed to generate offline fiscal signature", e);
  }
  return null;
}
