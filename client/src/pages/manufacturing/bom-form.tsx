import { Layout } from "@/components/layout";
import { useEffect } from "react";
import { useLocation, useParams } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useActiveCompany } from "@/hooks/use-active-company";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trash2, Plus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { QuantityInput } from "@/components/ui/quantity-input";


import { bomSchema } from "@shared/manufacturing";

export default function BomForm() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { activeCompanyId: companyId } = useActiveCompany();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: products } = useQuery({
    queryKey: [`/api/companies/${companyId}/products`],
    enabled: !!companyId,
  });

  const form = useForm<z.infer<typeof bomSchema>>({
    resolver: zodResolver(bomSchema),
    defaultValues: {
      isActive: true,
      name: "",
      version: "1.0",
      lines: [{ quantity: 1, unitOfMeasure: "pcs", type: "COMPONENT", scrapPercentage: 0 }]
    }
  });

  const { data: bom, isLoading: loadingBom, error: bomError } = useQuery<any>({
    queryKey: [`/api/companies/${companyId}/manufacturing/bom/${id}`],
    enabled: !!companyId && !!id,
  });
  useEffect(() => {
    if (bom) form.reset(bomSchema.parse(bom));
  }, [bom, form]);

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "lines"
  });

  const mutation = useMutation({
    mutationFn: async (data: z.infer<typeof bomSchema>) => {
      const res = await apiRequest(id ? "PUT" : "POST", `/api/companies/${companyId}/manufacturing/bom${id ? `/${id}` : ""}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/manufacturing/bom`] });
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/manufacturing/bom/${id}`] });
      toast({ title: "Success", description: id ? "BOM updated successfully" : "BOM created successfully" });
      setLocation("/manufacturing/bom");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  });

  if (id && (loadingBom || bomError || !bom)) return (
    <Layout><p role="status">{bomError ? "Unable to load this BOM. Please return to the list and try again." : "Loading BOM..."}</p>
      <Button variant="outline" onClick={() => setLocation("/manufacturing/bom")}>Back to BOMs</Button></Layout>
  );

  return (
    <Layout>
      <div className="space-y-6 max-w-4xl mx-auto">
      <PageHeader title={id ? "Edit Bill of Materials" : "Create Bill of Materials"}  />

      <Form {...form}>
        <form onSubmit={form.handleSubmit((d) => mutation.mutate(d))} className="space-y-8">
          <Card>
            <CardContent className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem>
                  <FormLabel>BOM Name (Recipe Name)</FormLabel>
                  <FormControl><Input {...field} placeholder="e.g. Standard Wooden Chair" /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              
              <FormField control={form.control} name="version" render={({ field }) => (
                <FormItem>
                  <FormLabel>Version</FormLabel>
                  <FormControl><Input {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={form.control} name="productId" render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel>Finished Good</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value?.toString()}>
                    <FormControl>
                      <SelectTrigger><SelectValue placeholder="Select the finished product" /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {((products as any[]) || []).map((p: any) => (
                        <SelectItem key={p.id} value={p.id.toString()}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6 space-y-4">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-medium">Raw Materials / Components</h3>
                <Button type="button" variant="outline" size="sm" onClick={() => append({ componentProductId: 0, quantity: 1, unitOfMeasure: "pcs", type: "COMPONENT", scrapPercentage: 0 })}>
                  <Plus className="h-4 w-4 mr-2" /> Add Component
                </Button>
              </div>

              {fields.map((field, index) => (
                <div key={field.id} className="flex flex-wrap gap-4 items-end border p-4 rounded-md">
                  <FormField control={form.control} name={`lines.${index}.componentProductId`} render={({ field }) => (
                    <FormItem className="flex-1">
                      <FormLabel>Component</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value?.toString()}>
                        <FormControl>
                          <SelectTrigger><SelectValue placeholder="Select raw material" /></SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {((products as any[]) || []).map((p: any) => (
                            <SelectItem key={p.id} value={p.id.toString()}>{p.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <FormField control={form.control} name={`lines.${index}.quantity`} render={({ field }) => (
                    <FormItem className="w-32">
                      <FormLabel>Quantity</FormLabel>
                      <FormControl><QuantityInput type="number" step="any" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <FormField control={form.control} name={`lines.${index}.unitOfMeasure`} render={({ field }) => (
                    <FormItem className="w-32">
                      <FormLabel>UOM</FormLabel>
                      <FormControl><Input {...field} placeholder="e.g. kg, L, pcs" /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <FormField control={form.control} name={`lines.${index}.type`} render={({ field }) => (
                    <FormItem className="w-40"><FormLabel>Type</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent><SelectItem value="COMPONENT">Component</SelectItem><SelectItem value="BY_PRODUCT">By-product</SelectItem><SelectItem value="CO_PRODUCT">Co-product</SelectItem></SelectContent>
                      </Select><FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name={`lines.${index}.scrapPercentage`} render={({ field }) => (
                    <FormItem className="w-28"><FormLabel>Scrap %</FormLabel><FormControl><Input type="number" min="0" max="100" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <Button aria-label="Remove component" disabled={fields.length === 1} type="button" variant="ghost" size="icon" onClick={() => remove(index)} className="text-red-500 mb-2">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="flex justify-end gap-4">
            <Button type="button" variant="outline" onClick={() => setLocation("/manufacturing/bom")}>Cancel</Button>
            <Button type="submit" disabled={mutation.isPending || !companyId}>
              {mutation.isPending ? "Saving..." : "Save Bill of Materials"}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  
    </Layout>
  );
}
