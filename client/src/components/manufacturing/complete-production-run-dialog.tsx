import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { QuantityInput } from "@/components/ui/quantity-input";


interface CompleteProductionRunDialogProps {
  companyId: string | number;
  productionRunId: string | number;
  plannedQuantity: string | number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CompleteProductionRunDialog({
  companyId,
  productionRunId,
  plannedQuantity,
  open,
  onOpenChange,
}: CompleteProductionRunDialogProps) {
  const [goodQuantity, setGoodQuantity] = useState<string>(plannedQuantity.toString());
  const [rejectedQuantity, setRejectedQuantity] = useState<string>("0");
  
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const completeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/manufacturing/production-runs/${productionRunId}/complete`, {
        goodQuantity,
        rejectedQuantity
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/manufacturing/production-runs/${productionRunId}`] });
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/manufacturing/production-runs`] });
      queryClient.invalidateQueries({ predicate: query => {
        const key = String(query.queryKey[0]);
        return key.includes(`/api/companies/${companyId}/`) && /products|inventory|stock|manufacturing/.test(key);
      } });
      toast({ title: "Success", description: "Production run completed and inventory updated!" });
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  });

  const handleComplete = () => {
    if (!goodQuantity || !rejectedQuantity || ![Number(goodQuantity), Number(rejectedQuantity)].every(q => Number.isFinite(q) && q >= 0) || Number(goodQuantity) + Number(rejectedQuantity) <= 0) {
      toast({ title: "Validation Error", description: "Enter non-negative quantities with a total greater than zero", variant: "destructive" });
      return;
    }
    completeMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Complete Production Run</DialogTitle>
          <DialogDescription>
            Specify the outputs of this production run. Only Good Yield will be placed into stock. For recipes, any remaining component requirements are consumed automatically after accounting for prior issues and returns.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="goodQuantity">Good Yield Quantity (Finished Goods)</Label>
            <QuantityInput
              id="goodQuantity"
              type="number"
              step="any"
              value={goodQuantity}
              onChange={(e) => setGoodQuantity(e.target.value)}
            />
          </div>
          
          <div className="grid gap-2">
            <Label htmlFor="rejectedQuantity">Scrap / Rejected Quantity</Label>
            <QuantityInput
              id="rejectedQuantity"
              type="number"
              step="any"
              value={rejectedQuantity}
              onChange={(e) => setRejectedQuantity(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Scrap materials consumed will be factored into the variance costs, but will not increase finished good inventory.</p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={completeMutation.isPending}>
            Cancel
          </Button>
          <Button onClick={handleComplete} disabled={completeMutation.isPending}>
            {completeMutation.isPending ? "Completing..." : "Complete Run"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
