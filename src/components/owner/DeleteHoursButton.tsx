/** Delete on one hours entry (Emily, Dec 14): any program member, any current entry. Asks first. */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deleteHoursEntry } from "@/lib/homeowner-reopen.data";
import { ownerSaveMessage } from "@/lib/owner-save-error";

export function DeleteHoursButton({ entryId, label, onDeleted }: { entryId: string; label: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await deleteHoursEntry(entryId);
      toast.success("Deleted. Your hours total is updated.");
      setOpen(false);
      onDeleted();
    } catch (e) {
      toast.error(ownerSaveMessage(e as Error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setOpen(true)}>Delete</Button>
      <Dialog open={open} onOpenChange={(v) => { if (!busy) setOpen(v); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete these hours?</DialogTitle>
            <DialogDescription>{label}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">This removes the entry from your hours and your total.</p>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" variant="destructive" className="min-h-11" disabled={busy} onClick={() => void run()}>{busy ? "Deleting..." : "Delete"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
