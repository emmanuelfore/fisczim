import { useEffect, useMemo, useState } from "react";
import { Package, RotateCcw, Search } from "lucide-react";
import { type Branch } from "@shared/schema";
import { useProducts } from "@/hooks/use-products";
import { useBranchCatalog, useUpdateBranchCatalog } from "@/hooks/use-branches";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

interface BranchCatalogDialogProps {
  companyId: number;
  branch: Branch | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BranchCatalogDialog({
  companyId,
  branch,
  open,
  onOpenChange,
}: BranchCatalogDialogProps) {
  const { data: products = [], isLoading: productsLoading } = useProducts(
    companyId,
    undefined,
    { allBranches: true },
  );
  const { data: catalog, isLoading: catalogLoading } = useBranchCatalog(
    companyId,
    branch?.id,
  );
  const updateCatalog = useUpdateBranchCatalog(companyId);
  const { toast } = useToast();

  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open || !branch || catalogLoading) return;
    setSelected(new Set(catalog?.productIds ?? []));
    setSearch("");
  }, [open, branch?.id, catalog, catalogLoading]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...products]
      .filter((product) => {
        if (!query) return true;
        return (
          product.name.toLowerCase().includes(query) ||
          (product.sku ?? "").toLowerCase().includes(query) ||
          (product.category ?? "").toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        const categoryCompare = (a.category ?? "").localeCompare(b.category ?? "");
        return categoryCompare !== 0 ? categoryCompare : a.name.localeCompare(b.name);
      });
  }, [products, search]);

  const toggleProduct = (productId: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      filteredProducts.forEach((product) => next.add(product.id));
      return next;
    });
  };

  const clearSelection = () => setSelected(new Set());

  const handleSave = async () => {
    if (!branch) return;
    try {
      await updateCatalog.mutateAsync({
        branchId: branch.id,
        productIds: Array.from(selected),
        enabled: true,
      });
      toast({
        title: "Catalogue saved",
        description: `${branch.name} will now show ${selected.size} product${selected.size === 1 ? "" : "s"}.`,
      });
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: "Could not save catalogue",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleUseFullCatalogue = async () => {
    if (!branch) return;
    if (
      !confirm(
        `Show every company product at ${branch.name}? This removes the branch-specific product list.`,
      )
    ) {
      return;
    }
    try {
      await updateCatalog.mutateAsync({
        branchId: branch.id,
        productIds: [],
        enabled: false,
      });
      toast({
        title: "Branch catalogue cleared",
        description: `${branch.name} will now show the full company catalogue.`,
      });
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: "Could not clear catalogue",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    }
  };

  const loading = productsLoading || catalogLoading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl rounded-[2rem] border-none shadow-2xl p-0 overflow-hidden">
        <DialogHeader className="bg-slate-900 text-white px-8 py-8">
          <div className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center mb-3 border border-white/20">
            <Package className="w-5 h-5 text-white" />
          </div>
          <DialogTitle className="text-xl font-black">
            Branch Product Catalogue
          </DialogTitle>
          <DialogDescription className="text-slate-400 font-medium">
            {branch
              ? `Choose exactly which products ${branch.name} can sell.`
              : "Choose the products this branch can sell."}
          </DialogDescription>
        </DialogHeader>

        <div className="p-6 space-y-4 bg-white">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search products, SKUs or categories..."
                className="pl-10 rounded-xl border-slate-200"
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="rounded-xl" onClick={selectAllVisible}>
                Select shown
              </Button>
              <Button type="button" variant="ghost" className="rounded-xl" onClick={clearSelection}>
                Clear
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>{selected.size} selected</span>
            <span>{filteredProducts.length} shown</span>
          </div>

          <div className="max-h-[48vh] overflow-y-auto rounded-2xl border border-slate-100 divide-y divide-slate-50">
            {loading ? (
              <div className="p-8 text-center text-sm font-bold text-slate-400">
                Loading catalogue...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="p-8 text-center text-sm font-bold text-slate-400">
                No products match your search.
              </div>
            ) : (
              filteredProducts.map((product) => (
                <label
                  key={product.id}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 cursor-pointer"
                >
                  <Checkbox
                    checked={selected.has(product.id)}
                    onCheckedChange={() => toggleProduct(product.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-800 truncate">
                      {product.name}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {[product.category, product.sku].filter(Boolean).join(" · ") || "Uncategorised"}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-slate-500">
                    ${Number(product.price).toFixed(2)}
                  </span>
                </label>
              ))
            )}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
            <p className="text-[11px] font-medium text-slate-500">
              Saving replaces this branch's catalogue. Use "full catalogue" to remove the restriction.
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0 gap-1.5 text-slate-500"
              onClick={handleUseFullCatalogue}
              disabled={updateCatalog.isPending}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Full catalogue
            </Button>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 bg-slate-50 border-t border-slate-100">
          <Button variant="outline" className="rounded-xl" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className="rounded-xl btn-gradient font-black"
            onClick={handleSave}
            disabled={!branch || updateCatalog.isPending}
          >
            {updateCatalog.isPending ? "Saving..." : "Save Catalogue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
