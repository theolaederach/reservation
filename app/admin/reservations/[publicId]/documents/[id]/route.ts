import { requireAdmin } from "@/lib/admin-session";
import { isPublicId } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";
import { getDocument } from "@/lib/school/documents";
import type { DocumentFile, DocumentKind } from "@/lib/school/documents";

const NAMES: Record<DocumentKind, string> = { preparation: "preparation", statement: "decompte", signed: "decompte-signe" };

/**
 * Give the admin a sheet of a school, as it was sent or signed.
 *
 * Args :
 * request (Request): unused.
 * params (Promise): public identifier of the reservation, and document to open.
 *
 * Return :
 * The file (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/admin/reservations/[publicId]/documents/[id]">): Promise<Response> {
  await requireAdmin();
  const { publicId, id } = await params;
  if (!isPublicId(publicId) || !/^\d{1,9}$/.test(id)) return new Response("Document introuvable.", { status: 404 });
  try {
    const document: DocumentFile | null = await getDocument(getPool(), publicId, Number(id));
    if (!document) return new Response("Document introuvable.", { status: 404 });
    const extension: string = document.mime === "application/pdf" ? "pdf" : "jpg";
    return new Response(new Uint8Array(document.data), {
      headers: {
        "Content-Type": document.mime,
        "Content-Disposition": `inline; filename="${NAMES[document.kind]}-${id}.${extension}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    logger.error("School document could not be read", { error, publicId, id });
    return new Response("Le document n'a pas pu être ouvert. Réessayez dans quelques instants.", { status: 500 });
  }
}
