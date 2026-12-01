/**
 * #34: after a file is stored on a Task whose step names a OneDrive folder, copy it into that
 * folder inside the home's SharePoint folder (Home details: "Home folder in SharePoint").
 * Behind the off-by-default switch `onedrive_task_copy`. Never overwrites: name collisions get
 * a new name. One copy per file, recorded as an onboarding_project_events row (kind onedrive_copied).
 */
import { callAsAppUser } from "@/integrations/lovable/appUserConnector";
import { getServiceSharePointConnectionKey } from "./sharepoint-connection.server";
import { SHAREPOINT_CONNECTOR_ID, SHAREPOINT_GATEWAY_BASE_URL } from "./sharepoint";
import { ATTACHMENT_BUCKET } from "./attachments";
import { kindSettings, oneDriveFolderParts } from "./onboarding-task-kinds";

type Db = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export type CopyResult = { copied: number; skipped: string | null; failed: number };

function shareId(url: string) {
  return "u!" + Buffer.from(url, "utf8").toString("base64").replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-");
}

export async function copyTaskFilesToOneDrive(caller: Db, admin: Db & { storage: any }, userId: string, taskId: string, documentIds: string[]): Promise<CopyResult> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const flag = await admin.from("feature_flags").select("enabled").eq("key", "onedrive_task_copy").maybeSingle();
  if (!flag.data?.enabled) return { copied: 0, skipped: "off", failed: 0 };

  // The caller must be able to read the Task (RLS); everything after uses the service client.
  const task = await caller.from("onboarding_tasks").select("id, property_id, kind_settings, template_task_id, is_demo").eq("id", taskId).maybeSingle();
  if (task.error || !task.data) throw new Error("You can't open this Task.");
  let folder = kindSettings(task.data.kind_settings).oneDriveFolder;
  if (!folder && task.data.template_task_id) {
    const step = await admin.from("onboarding_template_tasks").select("kind_settings").eq("id", task.data.template_task_id).maybeSingle();
    folder = kindSettings(step.data?.kind_settings).oneDriveFolder;
  }
  const parts = oneDriveFolderParts(folder);
  if (!parts) return { copied: 0, skipped: "no_folder", failed: 0 };
  if (task.data.is_demo) return { copied: 0, skipped: "demo", failed: 0 };

  const project = await admin.from("onboarding_projects").select("id, external_refs").eq("property_id", task.data.property_id).neq("status", "cancelled").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const homeUrl = (project.data?.external_refs as Record<string, string> | null)?.["property_folder"];
  if (!project.data || !homeUrl || !/^https:\/\//i.test(homeUrl)) return { copied: 0, skipped: "no_home_folder", failed: 0 };

  const key = await getServiceSharePointConnectionKey();
  if (!key) return { copied: 0, skipped: "no_connection", failed: 0 };
  const graph = async (path: string, init?: RequestInit) => {
    const r = await callAsAppUser({ gatewayBaseUrl: SHAREPOINT_GATEWAY_BASE_URL, connectorId: SHAREPOINT_CONNECTOR_ID, connectionAPIKey: key, path, ...(init ? { init } : {}) });
    if (!r.ok) { const body = await r.text(); console.error(`OneDrive copy [${r.status}]: ${body}`); throw new Error(`SharePoint [${r.status}]`); }
    return r.status === 204 ? null : r.json();
  };

  const home = await graph(`/shares/${shareId(homeUrl)}/driveItem?$select=id,parentReference`);
  const driveId = String(home.parentReference.driveId);
  let parentId = String(home.id);
  for (const name of parts) {
    try {
      const found = await graph(`/drives/${driveId}/items/${parentId}:/${encodeURIComponent(name)}?$select=id,folder`);
      if (!found.folder) throw new Error("A file has the folder's name.");
      parentId = String(found.id);
    } catch (e) {
      if (!String(e).includes("[404]")) throw e;
      const made = await graph(`/drives/${driveId}/items/${parentId}/children`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }) });
      parentId = String(made.id);
    }
  }

  const docs = await admin.from("documents").select("id, storage_path, original_filename, title, upload_status, archived_at, deleted_at, entity_type, entity_id")
    .in("id", documentIds).eq("entity_type", "onboarding_task").eq("entity_id", taskId);
  const done = await admin.from("onboarding_project_events").select("new_value").eq("property_id", task.data.property_id).eq("kind", "onedrive_copied").in("new_value", documentIds);
  const already = new Set(((done.data ?? []) as { new_value: string }[]).map((r) => r.new_value));
  let copied = 0, failed = 0;
  for (const d of (docs.data ?? []) as { id: string; storage_path: string | null; original_filename: string | null; title: string | null; upload_status: string; archived_at: string | null; deleted_at: string | null }[]) {
    if (already.has(d.id) || d.upload_status !== "stored" || d.archived_at || d.deleted_at || !d.storage_path) continue;
    try {
      const blob = await admin.storage.from(ATTACHMENT_BUCKET).download(d.storage_path);
      if (blob.error || !blob.data) throw new Error("Could not read the file.");
      const bytes = new Uint8Array(await (blob.data as Blob).arrayBuffer());
      const name = (d.original_filename || d.title || "file").replace(/[\\/:*?"<>|#%]/g, "-");
      const session = await graph(`/drives/${driveId}/items/${parentId}:/${encodeURIComponent(name)}:/createUploadSession`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename" } }) });
      const chunk = 320 * 1024 * 16;
      let url: string | null = null;
      for (let start = 0; start < bytes.length || (bytes.length === 0 && start === 0); start += chunk) {
        const end = Math.min(start + chunk, bytes.length);
        const r = await fetch(session.uploadUrl, { method: "PUT", headers: { "Content-Length": String(end - start), "Content-Range": `bytes ${start}-${Math.max(end - 1, 0)}/${bytes.length}` }, body: bytes.slice(start, end) });
        if (!r.ok) { console.error(`OneDrive upload [${r.status}]: ${await r.text()}`); throw new Error("Upload failed."); }
        if (r.status !== 202) { url = String((await r.json()).webUrl ?? ""); break; }
        if (bytes.length === 0) break;
      }
      await admin.from("onboarding_project_events").insert({
        project_id: project.data.id, property_id: task.data.property_id, kind: "onedrive_copied",
        summary: `Saved ${name} to OneDrive: ${parts.join(" / ")}`, detail: url, new_value: d.id, actor: userId, is_demo: false,
      });
      copied += 1;
    } catch (e) {
      console.error("OneDrive copy failed", d.id, e);
      failed += 1;
    }
  }
  return { copied, skipped: null, failed };
}
