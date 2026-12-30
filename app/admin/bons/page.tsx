import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { INPUT_STYLE } from "@/components/admin/fields";
import { LINE_STYLES, StatusBadge } from "@/components/status-badge";
import { listVouchers } from "@/lib/admin/vouchers";
import type { VoucherView } from "@/lib/admin/vouchers";
import { requireAdmin } from "@/lib/admin-session";
import { getPool } from "@/lib/db/pool";
import { formatDuration, formatPrice } from "@/lib/format";
import { describeVoucherState, getVoucherTone } from "@/lib/vouchers/labels";
import type { Voucher } from "@/lib/vouchers/lookup";

export const instant = false;
export const metadata: Metadata = { title: "Bons", robots: { index: false } };

const VIEWS: [VoucherView, string][] = [["valid", "Valables"], ["used", "Utilisés"], ["expired", "Expirés"], ["disabled", "Désactivés"]];

/**
 * List of vouchers.
 *
 * Args :
 * searchParams (Promise): chosen group and search text.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminVouchersPage({ searchParams }: PageProps<"/admin/bons">) {
  await connection();
  await requireAdmin();
  const query = await searchParams;
  const search: string = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const view: VoucherView = VIEWS.find(([code]) => code === query.vue)?.[0] ?? "valid";
  const vouchers: Voucher[] = await listVouchers(getPool(), view, search);

  return (
    <AdminPage title="Bons">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <nav aria-label="Filtrer" className="flex flex-wrap gap-2 text-sm">
            {VIEWS.map(([code, label]) => (
              <Link
                key={code}
                href={`/admin/bons?vue=${code}`}
                aria-current={!search && code === view ? "page" : undefined}
                className="pressable rounded-md border border-bark px-3 py-2 aria-[current=page]:bg-bark aria-[current=page]:text-white"
              >
                {label}
              </Link>
            ))}
          </nav>
          <form action="/admin/bons" className="flex items-end gap-2">
            <label className="text-sm font-bold">
              Code, nom ou courriel
              <input type="search" name="q" defaultValue={search} className={`${INPUT_STYLE} font-normal`} />
            </label>
            <button type="submit" className="pressable rounded-md bg-bark px-4 py-2 text-white hover:bg-bark-dark">Chercher</button>
          </form>
        </div>
      </Card>
      <Card title={search ? `Résultats pour « ${search} »` : undefined}>
        <Link href="/admin/bons/nouveau" className="pressable mb-4 inline-block rounded-md bg-bark px-4 py-2 text-white hover:bg-bark-dark">Nouveau bon</Link>
        {vouchers.length === 0 && <p>Aucun bon.</p>}
        <ul className="space-y-2">
          {vouchers.map((voucher) => (
            <li key={voucher.publicId}>
              <Link href={`/admin/bons/${voucher.publicId}`} className={`grid gap-1 rounded border-l-8 px-3 py-3 sm:grid-cols-[11rem_1fr_13rem] ${LINE_STYLES[getVoucherTone(voucher)]}`}>
                <strong className="font-mono">{voucher.code}</strong>
                <span>
                  <strong className="block">
                    {voucher.activity ? `${voucher.activity.title}, ${formatDuration(voucher.durationMinutes ?? 0)}` : "Réduction"}
                  </strong>
                  <span className="break-words">{voucher.contact?.name || "Sans nom"}</span>
                </span>
                <span className="text-sm sm:text-right">
                  <StatusBadge tone={getVoucherTone(voucher)} label={describeVoucherState(voucher)} />
                  <span className="mt-1 block">{formatPrice(voucher.valueCents)}{voucher.origin === "gift" && ", offert"}{voucher.isTest && " (test)"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {vouchers.length === 200 && <p className="mt-4 text-sm">Seuls les 200 premiers sont affichés. Utilisez la recherche.</p>}
      </Card>
    </AdminPage>
  );
}
