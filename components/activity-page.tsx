import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BookingForm } from "@/components/booking-form";
import { PriceTable } from "@/components/price-table";
import { isInvoiced } from "@/lib/booking/groups";
import { farmToday } from "@/lib/booking/time";
import { getActivity, getAdultsInfo, listAgeBands } from "@/lib/content/activities";
import type { Activity, AgeBand } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { getCurrentVoucher } from "@/lib/voucher-cookie";
import type { Voucher } from "@/lib/vouchers/lookup";
import { toOffer } from "@/lib/vouchers/offer";
import type { VoucherOffer } from "@/lib/vouchers/pricing";

/**
 * Page of one activity with its booking form.
 *
 * Args :
 * slug (string): address of the activity.
 * durationMinutes (number | null): duration to preselect, null for the usual one.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export async function ActivityPage({ slug, durationMinutes }: { slug: string; durationMinutes: number | null }) {
  await connection();
  const activity: Activity | null = await getActivity(getPool(), slug);
  if (!activity) notFound();
  if (durationMinutes !== null && !activity.rates.some((rate) => rate.durationMinutes === durationMinutes)) notFound();

  const ageBands: AgeBand[] = await listAgeBands(getPool());

  const voucher: Voucher | null = await getCurrentVoucher();
  const isGroup: boolean = isInvoiced(activity.audience);
  const isForOther: boolean = Boolean(voucher?.activity && voucher.activity.id !== activity.id);
  const offer: VoucherOffer | null = voucher && !isForOther && !isGroup ? toOffer(voucher) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-10">
      <div className="grid items-center gap-8 md:grid-cols-[1fr_auto]">
        <div>
          <h1 className="text-4xl font-semibold text-bark-dark sm:text-5xl">{activity.title}</h1>
          <p className="mt-5 text-lg">{activity.summary}</p>
          <p className="mt-3 max-w-3xl whitespace-pre-line">{activity.description}</p>
        </div>
        {activity.photoUrl && (
          <Image
            src={activity.photoUrl}
            alt=""
            width={640}
            height={640}
            priority
            className="mx-auto size-60 rounded-full object-cover lg:size-72"
          />
        )}
      </div>
      {isForOther && voucher?.activity && (
        <p className="mt-8 rounded-md bg-meadow-light p-4">
          Votre bon est valable pour l&apos;activité{" "}
          <Link href={`/${voucher.activity.slug}`} className="font-bold underline">{voucher.activity.title}</Link>. Il ne
          s&apos;applique pas ici.
        </p>
      )}
      {isGroup && voucher && !voucher.activity && (
        <p className="mt-8 rounded-md bg-meadow-light p-4">Les bons ne sont pas valables pour les écoles et les groupes d&apos;enfants.</p>
      )}
      <div className="mt-10 grid items-start gap-8 lg:grid-cols-[3fr_2fr]">
        <BookingForm
          // Adding or removing a voucher starts again with its group
          key={offer?.code ?? ""}
          voucher={offer}
          slug={activity.slug}
          audience={activity.audience}
          adultRule={activity.adultRule}
          groupNote={activity.groupNote}
          rates={activity.rates}
          options={activity.options}
          formulas={activity.formulas}
          ageBands={ageBands.filter((band) => band.code !== "babies" && !activity.excludedAges.includes(band.code))}
          acceptsBabies={!activity.excludedAges.includes("babies")}
          excludedBands={ageBands.filter((band) => activity.excludedAges.includes(band.code))}
          advisedAge={activity.advisedAge}
          adultsInfo={await getAdultsInfo(getPool())}
          initialDuration={durationMinutes}
          today={farmToday(new Date())}
        />
        <PriceTable audience={activity.audience} rates={activity.rates} note={activity.priceNote} formulas={activity.formulas} />
      </div>
    </div>
  );
}
