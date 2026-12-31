/**
 * What was saved with one entry: what the opportunity asked, the links, the files by name and her notes.
 * The same block on Home, in My history and in the edit windows, so no screen can leave a part out.
 */
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LinkedText } from "@/components/owner/LinkedText";
import { SavedWorkFile } from "@/components/owner/OwnerWorkForm";
import { participationEvidenceUrlFn } from "@/lib/owner-evidence.functions";
import { entryFiles, savedLinks, type WorkHistoryRow } from "@/lib/owner-work-history";

export function AskedText({ asked }: { asked: string | null | undefined }) {
  if (!asked) return null;
  return (
    <details className="group text-sm">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 font-medium text-primary [&::-webkit-details-marker]:hidden">
        What we asked <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <LinkedText text={asked} className="block whitespace-pre-wrap break-words pb-2 text-muted-foreground" />
    </details>
  );
}

export function SavedEntryDetails({ row, shownText = "" }: { row: WorkHistoryRow; shownText?: string | null }) {
  const links = savedLinks(row).filter((l) => !(shownText ?? "").includes(l));
  const files = entryFiles(row);
  return (
    <div className="space-y-1">
      <AskedText asked={row.asked} />
      {links.length ? (
        <ul className="space-y-1 text-sm" aria-label="Links">
          {links.map((l) => <li key={l}><LinkedText text={l} className="break-words" /></li>)}
        </ul>
      ) : null}
      {row.files.length || files.length ? (
        <ul aria-label="Files">
          {row.files.map((f) => <li key={f.document_id}><SavedWorkFile file={f} /></li>)}
          {files.map((f) => <li key={f.path}><EvidenceFile {...f} /></li>)}
        </ul>
      ) : null}
      {row.note ? <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">Note: <LinkedText text={row.note} /></p> : null}
    </div>
  );
}

function EvidenceFile({ entryId, index, name }: { entryId: string; index: number; name: string }) {
  const get = useServerFn(participationEvidenceUrlFn);
  const open = async () => {
    try {
      const r = await get({ data: { entryId, index } });
      window.open(r.url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("This file could not open. Please try again.");
    }
  };
  return (
    <Button type="button" variant="link" className="h-auto min-h-11 max-w-full whitespace-normal break-all px-0 text-left" onClick={() => void open()}>
      {name}
    </Button>
  );
}
