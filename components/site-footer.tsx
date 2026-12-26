import { FARM } from "@/lib/farm";

/**
 * Footer with the farm's contact details.
 *
 * Return :
 * The footer (JSX.Element)
 */
export function SiteFooter() {
  return (
    <footer id="contact" className="mt-16 bg-bark-dark px-4 py-10 text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-6">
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
      </div>
    </footer>
  );
}
