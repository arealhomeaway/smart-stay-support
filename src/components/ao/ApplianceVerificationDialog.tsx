import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MultiFileUpload } from "@/components/MultiFileUpload";
import { beginUploadFn, completeUploadFn } from "@/lib/attachments.functions";
import { createAttachmentUploader } from "@/lib/attachment-upload-client";
import { completeApplianceVerification, type ApplianceVerificationRow } from "@/lib/ao-data";

/** A genuine staff verification, with files deliberately shared to this home's owner. */
export function ApplianceVerificationDialog({ verification, propertyId, onClose, onSaved }: {
  verification: ApplianceVerificationRow | null;
  propertyId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const begin = useServerFn(beginUploadFn);
  const complete = useServerFn(completeUploadFn);
  const intent = useRef((file: File, key: string) => ({
    entityType: "property" as const,
    entityId: propertyId,
    uploadKey: key,
    filename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    visibility: "owner_shared" as const,
    category: "maintenance",
  }));
  intent.current = (file, key) => ({
    entityType: "property" as const, entityId: propertyId, uploadKey: key, filename: file.name,
    mimeType: file.type, sizeBytes: file.size, visibility: "owner_shared" as const, category: "maintenance",
  });
  const [upload] = useState(() => createAttachmentUploader(begin, complete, (file, key) => intent.current(file, key)));
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<{ document_id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const save = useMutation({
    mutationFn: (id: string) => completeApplianceVerification(id, notes, files),
    onSuccess: () => {
      toast.success("Existing appliances verified. The homeowner card is open.");
      setNotes(""); setFiles([]); onSaved(); onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <Dialog open={Boolean(verification)} onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Verify existing appliances</DialogTitle>
          <DialogDescription>Record what you checked and share clear model or serial label photos with the homeowner.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="appliance-verification-notes">What did you verify?</Label>
          <Textarea id="appliance-verification-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} />
        </div>
        <MultiFileUpload
          label="Add owner-shared appliance records or label photos"
          autoStart
          upload={async (file, progress, key) => ({ document_id: await upload(file, progress, key), name: file.name })}
          onBusyChange={setBusy}
          onResults={(added) => setFiles((current) => [...current, ...added.filter((file) => !current.some((existing) => existing.document_id === file.document_id))])}
        />
        {files.length ? <ul className="text-sm text-muted-foreground">{files.map((file) => <li key={file.document_id}>{file.name}</li>)}</ul> : null}
        {save.isError ? <p role="alert" className="text-sm text-destructive">{save.error.message}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" disabled={save.isPending} onClick={onClose}>Cancel</Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={!verification || save.isPending || busy || notes.trim().length < 3 || files.length === 0}
            onClick={() => { if (verification) save.mutate(verification.id); }}
          >
            {save.isPending ? "Saving..." : "Verify and open card"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
