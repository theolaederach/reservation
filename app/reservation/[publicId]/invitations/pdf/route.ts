import { redirect } from "next/navigation";
import { loadPhoto } from "@/lib/activity-photo";
import { isPublicId } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { hasInvitations, InvitationError, readInvitation } from "@/lib/invitations/content";
import type { InvitationContent, InvitationPhoto } from "@/lib/invitations/content";
import { getInvitationTexts, listInvitationPhotos } from "@/lib/invitations/gallery";
import { buildInvitationPdf } from "@/lib/invitations/pdf";
import { invitationLoginPath } from "@/lib/next-path";
import { logger } from "@/lib/logger";
import { getOwnedReservation } from "@/lib/owned-reservation";
import { getCurrentCustomer } from "@/lib/session-cookie";

// The form only holds short texts
const MAX_FORM_BYTES = 20_000;

/**
 * Send a reloaded or shared address back to the form, because the typed texts are never stored.
 *
 * Args :
 * request (Request): unused.
 * context (RouteContext): public identifier of the reservation.
 *
 * Return :
 * A redirection to the form (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/reservation/[publicId]/invitations/pdf">): Promise<Response> {
  const { publicId } = await params;
  redirect(`/reservation/${encodeURIComponent(publicId)}/invitations`);
}

/**
 * Create the invitations of the signed-in customer. The typed texts are neither stored nor logged.
 *
 * Args :
 * request (Request): form filled in by the customer.
 * context (RouteContext): public identifier of the reservation.
 *
 * Return :
 * The PDF, or a message that explains the refusal (Promise<Response>)
 */
export async function POST(request: Request, { params }: RouteContext<"/reservation/[publicId]/invitations/pdf">): Promise<Response> {
  const { publicId } = await params;
  const refuse = (message: string, status: number): Response =>
    new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  if (!isPublicId(publicId)) return new Response(null, { status: 404 });
  // 303 turns the form into a simple visit of the login page
  if (!(await getCurrentCustomer())) return new Response(null, { status: 303, headers: { Location: invitationLoginPath(publicId) } });
  const reservation: Reservation | null = await getOwnedReservation(publicId);
  const now = new Date();
  if (!reservation || !hasInvitations(reservation, now)) return refuse("Invitations introuvables.", 404);
  if (Number(request.headers.get("content-length")) > MAX_FORM_BYTES) return refuse("Le formulaire est trop long.", 413);

  try {
    const photos: InvitationPhoto[] = await listInvitationPhotos(getPool(), reservation.id);
    const content: InvitationContent = readInvitation(await request.formData(), reservation, photos, now);
    const images: (Buffer | null)[] = await Promise.all(
      content.photoIds.map((id) => loadPhoto(getPool(), photos.find((photo) => photo.id === id)?.url ?? null)),
    );
    const pdf: Buffer = await buildInvitationPdf(
      reservation, content, await getInvitationTexts(getPool()), images.filter((image) => image !== null),
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="invitations-ferme-les-biolles.pdf"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof InvitationError) return refuse(`${error.message} Revenez à l'onglet précédent pour corriger.`, 400);
    logger.error("Invitation PDF could not be created", { error, publicId });
    return refuse("Les invitations n'ont pas pu être créées. Réessayez dans quelques instants.", 500);
  }
}
