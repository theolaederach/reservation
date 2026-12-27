import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAdmin } from "@/app/admin/actions";

/**
 * Frame of the panel pages: navigation, title and content.
 *
 * Args :
 * title (string): title of the page.
 * children (ReactNode): content.
 *
 * Return :
 * The frame (JSX.Element)
 */
export function AdminPage({ title, children }: { title: string; children: ReactNode }) {
  const linkStyle: string = "pressable rounded px-3 py-2 hover:bg-meadow-light";
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <nav aria-label="Administration" className="flex flex-wrap items-center gap-1 rounded-lg bg-white p-2 text-sm font-bold shadow">
        <Link href="/admin" className={linkStyle}>Réservations</Link>
        <Link href="/admin/reservations/nouvelle" className={linkStyle}>Nouvelle réservation</Link>
        <Link href="/admin/agenda" className={linkStyle}>Agenda</Link>
        <Link href="/admin/annulation" className={linkStyle}>Annulation</Link>
        <Link href="/admin/activites" className={linkStyle}>Activités</Link>
        <Link href="/admin/newsletter" className={linkStyle}>Newsletter</Link>
        <Link href="/admin/reglages" className={linkStyle}>Réglages</Link>
        <form action={signOutAdmin} className="ml-auto">
          <button type="submit" className={linkStyle}>Se déconnecter</button>
        </form>
      </nav>
      <h1 className="mt-8 text-4xl font-semibold text-bark-dark">{title}</h1>
      <div className="mt-6 space-y-6">{children}</div>
    </div>
  );
}

/**
 * White card with an optional title.
 *
 * Args :
 * title (string | undefined): title of the card.
 * children (ReactNode): content.
 *
 * Return :
 * The card (JSX.Element)
 */
export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg bg-white p-5 shadow-xl sm:p-6">
      {title && <h2 className="mb-4 text-xl font-semibold">{title}</h2>}
      {children}
    </section>
  );
}
