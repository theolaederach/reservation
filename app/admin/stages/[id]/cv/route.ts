import { requireAdmin } from "@/lib/admin-session";
import { getStagesPool } from "@/lib/db/stages-pool";
import { logger } from "@/lib/logger";
import { getApplication } from "@/lib/stages/applications";
import type { Application } from "@/lib/stages/applications";
import { getCvDirectory, readCv } from "@/lib/stages/cv";

/**
 * Download the CV of an application.
 *
 * Args :
 * request (Request): unused.
 * params (Promise): identifier of the application.
 *
 * Return :
 * The file, always as a download (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/admin/stages/[id]/cv">): Promise<Response> {
  await requireAdmin();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) return new Response(null, { status: 404 });
  try {
    const application: Application | null = await getApplication(getStagesPool(), Number(id));
    if (!application?.cvFilename) return new Response("Pas de CV pour cette candidature.", { status: 404 });
    const content: Buffer | null = await readCv(getCvDirectory(process.env), application.cvFilename);
    if (!content) {
      logger.error("CV file is missing", { id: application.id });
      return new Response("Le fichier de ce CV est introuvable sur le serveur.", { status: 404 });
    }
    // encodeURIComponent leaves these characters, which the header does not allow
    const name: string = encodeURIComponent((application.cvOriginalName ?? application.cvFilename).toWellFormed())
      .replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
    return new Response(new Uint8Array(content), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    logger.error("CV could not be read", { error });
    return new Response(null, { status: 500 });
  }
}
