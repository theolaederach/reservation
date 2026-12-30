import Link from "next/link";
import { FARM } from "@/lib/farm";

/**
 * Footer with the farm's contact details, the newsletter and the internships.
 *
 * Return :
 * The footer (JSX.Element)
 */
export function SiteFooter() {
  return (
    <footer id="contact" className="mt-16 bg-bark-dark print:hidden px-4 py-10 text-white">
      <div className="mx-auto grid max-w-6xl gap-8 sm:grid-cols-2 lg:grid-cols-4">
        <address className="not-italic leading-7">
          <strong>{FARM.name}</strong> - {FARM.owner}
          <br />
          {FARM.street}, {FARM.city}
        </address>
        <p className="leading-7">
          <a className="underline" href={`mailto:${FARM.email}`}>{FARM.email}</a>
          <br />
          <a className="underline" href={FARM.phoneLink}>{FARM.phone}</a>
        </p>
        <section aria-labelledby="newsletter-title" className="max-w-xs leading-7">
          <h2 id="newsletter-title" className="tracking-normal font-bold">Newsletter</h2>
          <p>Recevez les nouvelles de la ferme par courriel.</p>
          <Link className="underline" href="/newsletter">Activer ou désactiver la newsletter</Link>
        </section>
        <section aria-labelledby="internship-title" className="max-w-xs leading-7">
          <h2 id="internship-title" className="font-bold">Stages</h2>
          <p>Vivez le quotidien de la ferme, de 3 semaines à 3 mois.</p>
          <Link className="underline" href="/stages">Postuler pour un stage</Link>
        </section>
      </div>
    </footer>
  );
}
