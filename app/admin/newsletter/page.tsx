import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { addNewsletter } from "@/app/admin/newsletter-actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { NewsletterFields } from "@/components/admin/newsletter-fields";
import { describeSending, getSendingTone } from "@/lib/admin/labels";
import { LINE_STYLES, StatusBadge } from "@/components/status-badge";
import { requireAdmin } from "@/lib/admin-session";
import { getPool } from "@/lib/db/pool";
import { formatCount } from "@/lib/format";
import { listNewsletters } from "@/lib/newsletter/newsletters";
import type { Newsletter } from "@/lib/newsletter/newsletters";
import { countSubscribers } from "@/lib/newsletter/subscription";

export const instant = false;
export const metadata: Metadata = { title: "Newsletter", robots: { index: false } };

/**
 * List of the newsletters and form for a new one.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminNewslettersPage() {
  await connection();
  await requireAdmin();
  const newsletters: Newsletter[] = await listNewsletters(getPool());

  return (
    <AdminPage title="Newsletter">
      <Card title={formatCount(await countSubscribers(getPool()), "abonné")}>
        {newsletters.length === 0 && <p>Aucune newsletter pour le moment.</p>}
        <ul className="space-y-2">
          {newsletters.map((newsletter) => (
            <li key={newsletter.id}>
              <Link href={`/admin/newsletter/${newsletter.id}`} className={`flex flex-wrap justify-between gap-2 rounded border-l-8 px-3 py-3 ${LINE_STYLES[getSendingTone(newsletter)]}`}>
                <strong className="min-w-0 break-words">{newsletter.subject}</strong>
                <StatusBadge tone={getSendingTone(newsletter)} label={describeSending(newsletter)} />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Nouvelle newsletter">
        <AdminForm action={addNewsletter} submitLabel="Créer le brouillon">
          <NewsletterFields />
          <p className="text-sm">Rien n&apos;est envoyé à cette étape. Vous pourrez ajouter une photo et voir un aperçu.</p>
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
