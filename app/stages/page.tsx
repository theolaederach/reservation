import type { Metadata } from "next";
import { connection } from "next/server";
import { ApplicationForm } from "@/components/stages/application-form";
import { farmToday } from "@/lib/booking/time";
import { getStagesPool } from "@/lib/db/stages-pool";
import { FARM } from "@/lib/farm";
import { logger } from "@/lib/logger";
import { listPublicPeriods } from "@/lib/stages/periods";
import type { PublicPeriod } from "@/lib/stages/periods";
import { listQuestions } from "@/lib/stages/questions";
import type { Question } from "@/lib/stages/validation";

type FormContent = { periods: PublicPeriod[]; questions: Question[] };

export const instant = false;
export const metadata: Metadata = {
  title: "Candidature de stage",
  description: "Postulez pour un stage de 3 semaines à 3 mois à la Ferme Les Biolles, à Oleyres.",
};

/**
 * Read the unavailable periods and the questions, without failing when the internship database is down.
 *
 * Args :
 * today (string): current date at the farm.
 *
 * Return :
 * The content of the form, or null when it cannot be read (Promise<FormContent | null>)
 */
async function readContent(today: string): Promise<FormContent | null> {
  try {
    return { periods: await listPublicPeriods(getStagesPool(), today), questions: await listQuestions(getStagesPool()) };
  } catch (error) {
    logger.error("Internship database is unavailable", { error });
    return null;
  }
}

/**
 * Application form for an internship.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function InternshipPage() {
  await connection();
  const today: string = farmToday(new Date());
  const content: FormContent | null = await readContent(today);

  return (
    <div className="mx-auto max-w-3xl px-4 pt-10">
      <h1 className="text-4xl text-bark-dark sm:text-5xl">Candidature de stage</h1>
      <p className="mt-4 text-lg">
        Vivez le quotidien de la ferme pendant 3 semaines à 3 mois. Prenez le temps de répondre à chaque question : c&apos;est ce
        qui fait la différence entre les candidatures.
      </p>
      {content ? (
        <ApplicationForm today={today} {...content} />
      ) : (
        <div role="alert" className="mt-8 rounded-lg bg-white p-6 shadow-xl sm:p-8">
          <h2 className="text-2xl">Le formulaire est momentanément indisponible</h2>
          <p className="mt-3">
            Réessayez plus tard, ou contactez-nous au <a className="underline" href={FARM.phoneLink}>{FARM.phone}</a> ou à{" "}
            <a className="underline" href={`mailto:${FARM.email}`}>{FARM.email}</a>.
          </p>
        </div>
      )}
    </div>
  );
}
