import type { Metadata } from "next";
import type { RowDataPacket } from "mysql2/promise";
import { connection } from "next/server";
import { addVoucher } from "@/app/admin/bons/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field, TextArea } from "@/components/admin/fields";
import { VoucherFields } from "@/components/admin/voucher-fields";
import { requireAdmin } from "@/lib/admin-session";
import { farmToday } from "@/lib/booking/time";
import { listCountedBands } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { getVoucherExpiry, MAX_MESSAGE_LENGTH } from "@/lib/vouchers/purchase";

export const instant = false;
export const metadata: Metadata = { title: "Nouveau bon", robots: { index: false } };

/**
 * Form for a voucher sold on site or given by the farm.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function NewVoucherPage() {
  await connection();
  await requireAdmin();
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT DISTINCT a.id, a.title, a.position, r.duration_minutes FROM activities a JOIN rates r ON r.activity_id = a.id
     WHERE a.is_active AND a.audience = 'public' ORDER BY a.position, a.id, r.duration_minutes`,
  );
  const activities: { id: number; title: string; durations: number[] }[] = [...new Set(rows.map((row) => row.id as number))].map((id) => {
    const own: RowDataPacket[] = rows.filter((row) => row.id === id);
    return { id, title: own[0].title, durations: own.map((row) => row.duration_minutes) };
  });
  const now = new Date();

  return (
    <AdminPage title="Nouveau bon">
      <Card>
        <AdminForm action={addVoucher} submitLabel="Créer le bon">
          <VoucherFields activities={activities} ageBands={await listCountedBands(getPool())} />
          <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
            <legend className="mb-2 font-bold">Paiement</legend>
            <label className="flex items-center gap-2"><input type="radio" name="origin" value="on_site" className="accent-bark" defaultChecked />Payé sur place</label>
            <label className="flex items-center gap-2"><input type="radio" name="origin" value="gift" className="accent-bark" />Offert</label>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Prénom et nom (facultatif)" name="name" maxLength={120} />
            <Field label="Téléphone (facultatif)" name="phone" type="tel" maxLength={30} />
            <Field label="Courriel (facultatif)" name="email" type="email" maxLength={254} />
          </div>
          <TextArea label="Message pour le bénéficiaire (facultatif), imprimé sur le bon" name="recipientMessage" rows={3} maxLength={MAX_MESSAGE_LENGTH} />
          <TextArea label="Remarque pour la ferme (facultatif), jamais visible par le client" name="farmNote" rows={2} maxLength={1000} />
          <div className="max-w-xs">
            <Field label="Valable jusqu'au" name="expiresOn" type="date" min={farmToday(now)} defaultValue={getVoucherExpiry(now)} required />
          </div>
          <p className="text-sm">Le bon est utilisable tout de suite. Avec une adresse courriel, le code est envoyé au client.</p>
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
