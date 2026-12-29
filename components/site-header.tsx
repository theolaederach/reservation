import Image from "next/image";
import Link from "next/link";
import { FARM } from "@/lib/farm";

/**
 * Brown navigation bar, in the style of the main site.
 *
 * Return :
 * The header (JSX.Element)
 */
export function SiteHeader() {
  const linkStyle: string = "pressable rounded px-3 py-2 hover:bg-white hover:text-bark";
  return (
    <header className="print:hidden relative z-10 px-4 pt-4 sm:pt-6">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg bg-bark px-4 py-3 sm:px-8">
        <Link href="/" className="rounded bg-white p-1">
          <Image src={FARM.logoUrl} alt="Ferme Les Biolles, accueil" width={1200} height={413} className="h-10 w-auto" priority />
        </Link>
        <nav aria-label="Navigation principale" className="flex flex-wrap text-sm font-bold uppercase text-white">
          <Link href="/#activites" className={linkStyle}>Activités</Link>
          <Link href="/bons" className={linkStyle}>Bons</Link>
          <Link href="/mes-reservations" className={linkStyle}>Mes réservations</Link>
          <a href="#contact" className={linkStyle}>Contact</a>
          <a href={FARM.website} className={linkStyle}>La ferme</a>
        </nav>
      </div>
    </header>
  );
}
