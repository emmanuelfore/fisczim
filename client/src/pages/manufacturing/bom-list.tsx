import { ListPagination, useListPagination } from "@/components/ui/list-pagination";
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Layout } from "@/components/layout";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useActiveCompany } from "@/hooks/use-active-company";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";

export default function BomList() {
  const { activeCompanyId: companyId } = useActiveCompany();

  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<any>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const mutation = useMutation({
    mutationFn: async ({ bom, remove }: { bom: any; remove: boolean }) => {
      await apiRequest(remove ? "DELETE" : "PATCH", `/api/companies/${companyId}/manufacturing/bom/${bom.id}${remove ? "" : "/status"}`, remove ? undefined : { isActive: !bom.isActive });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/manufacturing/bom`] });
      setDeleting(null);
      toast({ title: "BOM updated" });
    },
    onError: (error: Error) => toast({ title: "Unable to update BOM", description: error.message, variant: "destructive" }),
  });
  const { data: boms, isLoading, error } = useQuery({
    queryKey: [`/api/companies/${companyId}/manufacturing/bom`],
    enabled: !!companyId,
  });
  const bomsPage = useListPagination(((boms as any[]) || []).filter(bom => `${bom.name} ${bom.version}`.toLowerCase().includes(search.toLowerCase())), [companyId, search]);

  return (
    <Layout>
      <div className="space-y-6">
      <div className="flex justify-between items-center">
        <PageHeader 
          title="Bill of Materials" 
           
        />
        <Link href={`/manufacturing/bom/new`}>
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            New BOM
          </Button>
        </Link>
      </div>

      <Input aria-label="Search BOMs" placeholder="Search BOM name or version..." value={search} onChange={e => setSearch(e.target.value)} />
      <p className="text-sm text-muted-foreground">BOMs used in production are protected from editing and deletion. Deactivate them and create a new version when the recipe changes.</p>
      {error && <p role="alert" className="text-destructive">Unable to load BOMs. Please try again.</p>}
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>BOM Name</TableHead>
              <TableHead>Version</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead><TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={5}>
                  <Skeleton className="h-10 w-full" />
                </TableCell>
              </TableRow>
            ) : ((boms as any[]) || [])?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center h-32 text-muted-foreground">
                  No Bill of Materials found. Create one to get started.
                </TableCell>
              </TableRow>
            ) : (
              bomsPage.rows.map((bom: any) => (
                <TableRow key={bom.id}>
                  <TableCell className="font-medium">{bom.name}</TableCell>
                  <TableCell>v{bom.version}</TableCell>
                  <TableCell>{bom.isActive ? "Active" : "Inactive"}</TableCell>
                  <TableCell>{format(new Date(bom.createdAt), "MMM d, yyyy")}</TableCell>
                  <TableCell><div className="flex gap-2">
                    <Link href={`/manufacturing/bom/${bom.id}/edit`}><Button variant="outline" size="sm"><Pencil className="mr-2 h-4 w-4" />Edit</Button></Link>
                    <Button variant="outline" size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate({ bom, remove: false })}>{bom.isActive ? "Deactivate" : "Activate"}</Button>
                    <Button variant="destructive" size="sm" disabled={mutation.isPending} onClick={() => setDeleting(bom)}><Trash2 className="mr-2 h-4 w-4" />Delete</Button>
                  </div></TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <ListPagination {...bomsPage.controls} />
      </div>
    </div>
  
      <AlertDialog open={!!deleting} onOpenChange={open => !open && !mutation.isPending && setDeleting(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
          <AlertDialogDescription>This permanently removes the BOM and its components. BOMs used by production runs cannot be deleted.</AlertDialogDescription>
        </AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={mutation.isPending} onClick={e => { e.preventDefault(); mutation.mutate({ bom: deleting, remove: true }); }}>{mutation.isPending ? "Deleting..." : "Delete BOM"}</AlertDialogAction>
        </AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}
