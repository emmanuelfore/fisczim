import { and, desc, eq, inArray } from "drizzle-orm";
import { auditLogs, suppliers } from "../../shared/schema.js";

export async function lastSupplierChange(tx:any, companyId:number, supplierId:number) {
  const [change]=await tx.select().from(auditLogs).where(and(
    eq(auditLogs.companyId,companyId),eq(auditLogs.entityType,"supplier"),
    eq(auditLogs.entityId,String(supplierId)),inArray(auditLogs.action,["SUPPLIER_CREATED","SUPPLIER_CHANGED"])
  )).orderBy(desc(auditLogs.id)).limit(1);
  return change as typeof auditLogs.$inferSelect | undefined;
}

// Serialize master maintenance against payment release in both payment paths.
export async function assertSupplierRelease(tx:any,companyId:number,supplierId:number,userId:string,expectedVersion?:number) {
  const [party]=await tx.select().from(suppliers).where(and(eq(suppliers.companyId,companyId),
    eq(suppliers.id,supplierId))).for("share");
  if(!party?.isActive) throw new Error("Select an active supplier for this company");
  const last=await lastSupplierChange(tx,companyId,supplierId);
  if(expectedVersion!==undefined && (last?.id??0)!==expectedVersion) throw new Error("Supplier changed after submission. Submit a new payment for approval.");
  if(last?.userId===userId) throw new Error("A different user must release payment after supplier maintenance");
}
