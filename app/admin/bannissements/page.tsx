import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { addBan, changeBannedMessage, removeBan } from "@/app/admin/bannissements/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field, TextArea } from "@/components/admin/fields";
import { requireAdmin } from "@/lib/admin-session";
import { getBannedMessage, listBannedUpcoming, listBans, MAX_BANNED_MESSAGE_LENGTH, MAX_REASON_LENGTH } from "@/lib/bans";
import type { Ban, BannedReservation } from "@/lib/bans";
import { getReservation, isPublicId } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { toFarmTime } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatShortDate, formatTime } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Bannissements", robots: { index: false } };

/**
 * People whom the farm refuses, and the message they read.
 *
 * Args :
 * searchParams (Promise): reservation whose customer fills the form.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminBansPage({ searchParams }: PageProps<"/admin/bannissements">) {
  await connection();
  await requireAdmin();
  const { reservation: publicId } = await searchParams;
  // The address only holds the identifier, so no personal data ends up in the history or the logs
  const source: Reservation | null =
    typeof publicId === "string" && isPublicId(publicId) ? await getReservation(getPool(), publicId) : null;
  const bans: Ban[] = await listBans(getPool());
  const upcoming: Map<number, BannedReservation[]> = await listBannedUpcoming(getPool(), bans);

  return (
    <AdminPage title="Bannissements">
      <Card title="Bannir une personne">
        <AdminForm key={source?.publicId ?? "empty"} action={addBan} submitLabel="Bannir">
          <p className="text-sm">
            Un seul élément identique suffit pour refuser une réservation en ligne ou une candidature de stage. Si le nom est
            courant, laissez-le vide : un homonyme serait aussi refusé.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Prénom et nom" name="name" maxLength={120} defaultValue={source?.contact?.name} />
            <Field label="Téléphone" name="phone" type="tel" maxLength={30} defaultValue={source?.contact?.phone} />
            <Field label="Courriel" name="email" type="email" maxLength={254} defaultValue={source?.contact?.email} />
          </div>
          <TextArea label="Motif (facultatif), visible seulement ici" name="reason" rows={2} maxLength={MAX_REASON_LENGTH} />
        </AdminForm>
      </Card>
      <Card title="Personnes bannies">
        {bans.length === 0 && <p>Personne n&apos;est banni.</p>}
        <ul className="divide-y divide-bark/20">
          {bans.map((ban) => (
            <li key={ban.id} className="grid gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto]">
              <div className="min-w-0 space-y-1">
                <strong className="block break-words">{ban.name || "Sans nom"}</strong>
                {(ban.email || ban.phone) && <p className="break-words">{[ban.email, ban.phone].filter(Boolean).join(", ")}</p>}
                <p className="text-sm">Depuis le {formatShortDate(toFarmTime(ban.createdAt).date)}</p>
                {ban.reason && <p className="whitespace-pre-line break-words text-sm">Motif : {ban.reason}</p>}
                {upcoming.has(ban.id) && (
                  <div className="rounded-md border border-red-800 bg-red-50 p-3 text-sm text-red-900">
                    <p className="font-bold">Réservations à venir, toujours valables :</p>
                    <ul className="list-disc pl-5">
                      {upcoming.get(ban.id)?.map((item) => (
                        <li key={item.publicId}>
                          <Link href={`/admin/reservations/${item.publicId}`} className="underline">
                            {item.title}, {formatDate(item.date)} à {formatTime(item.startMinute)}, {item.name || "sans nom"}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              <AdminForm action={removeBan.bind(null, ban.id)} submitLabel="Retirer" confirmation="Retirer cette personne de la liste ? Elle pourra de nouveau réserver." isDiscreet />
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Message affiché">
        <AdminForm action={changeBannedMessage} submitLabel="Enregistrer le message" isDiscreet keepsValues>
          <TextArea label="Message affiché aux personnes bannies" name="message" rows={3} maxLength={MAX_BANNED_MESSAGE_LENGTH} defaultValue={await getBannedMessage(getPool())} required />
          <p className="text-sm">Un texte trop précis révèle le bannissement, y compris à un homonyme.</p>
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
