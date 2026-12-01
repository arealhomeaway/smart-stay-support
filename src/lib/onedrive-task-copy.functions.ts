import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** #34: copy just-stored Task files to the step's OneDrive folder (switch onedrive_task_copy). */
export const copyTaskFilesToOneDriveFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ taskId: z.string().uuid(), documentIds: z.array(z.string().uuid()).min(1).max(50) }).parse(d))
  .handler(async ({ context, data }) => {
    const { copyTaskFilesToOneDrive } = await import("./onedrive-task-copy.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return copyTaskFilesToOneDrive(context.supabase as never, supabaseAdmin as never, context.userId, data.taskId, data.documentIds);
  });
