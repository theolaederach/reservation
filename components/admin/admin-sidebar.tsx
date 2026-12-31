"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOutAdmin } from "@/app/admin/actions";

type NavItem = { href: string; label: string; children?: NavItem[] };

const ITEMS: NavItem[] = [
  { href: "/admin", label: "Réservations" },
  { href: "/admin/reservations/nouvelle", label: "Nouvelle réservation" },
  { href: "/admin/agenda", label: "Agenda" },
  { href: "/admin/samedis", label: "Samedis matin" },
  { href: "/admin/annulation", label: "Annulation" },
  { href: "/admin/bons", label: "Bons", children: [{ href: "/admin/bons/nouveau", label: "Nouveau bon" }] },
  { href: "/admin/activites", label: "Activités" },
  { href: "/admin/invitations", label: "Invitations" },
  {
    href: "/admin/stages",
    label: "Stages",
    children: [
      { href: "/admin/stages/periodes", label: "Périodes" },
      { href: "/admin/stages/questions", label: "Questions" },
      { href: "/admin/stages/modeles", label: "Modèles de courriel" },
    ],
  },
  { href: "/admin/newsletter", label: "Newsletter" },
  { href: "/admin/bannissements", label: "Bannissements" },
  { href: "/admin/reglages", label: "Réglages" },
  { href: "/admin/mot-de-passe", label: "Mot de passe" },
];
const MAIN_ITEM: NavItem = { href: "/admin/comptes", label: "Comptes" };

/**
 * Tell whether an address belongs to a section.
 *
 * Args :
 * pathname (string): address of the page.
 * href (string): address of the section.
 *
 * Return :
 * True for the section itself and the pages below it (boolean)
 */
function isInside(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Find the entry of the current page: the most precise address that contains it.
 *
 * Args :
 * pathname (string): address of the page.
 * items (NavItem[]): entries of the menu.
 *
 * Return :
 * The entry, the first one by default (NavItem)
 */
function findCurrent(pathname: string, items: NavItem[]): NavItem {
  return items.flatMap((item) => [item, ...(item.children ?? [])])
    .filter(({ href }) => isInside(pathname, href))
    .reduce((best, item) => (item.href.length > best.href.length ? item : best), items[0]);
}

/**
 * Navigation of the panel: a column on large screens, a menu that opens on small ones.
 *
 * Args :
 * isMain (boolean): true to show the accounts, which only the main admin manages.
 * isLocked (boolean): true to show only the password page, until a temporary password is replaced.
 *
 * Return :
 * The navigation (JSX.Element)
 */
export function AdminSidebar({ isMain, isLocked }: { isMain: boolean; isLocked: boolean }) {
  const pathname: string = usePathname();
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const items: NavItem[] = isLocked
    ? ITEMS.filter(({ href }) => href === "/admin/mot-de-passe")
    : [...ITEMS, ...(isMain ? [MAIN_ITEM] : [])];
  const current: NavItem = findCurrent(pathname, items);
  const linkStyle: string =
    "pressable flex min-h-11 w-full items-center rounded-md px-3 py-2 text-left hover:bg-meadow-light aria-[current=page]:bg-bark aria-[current=page]:text-white";

  const renderLink = ({ href, label }: NavItem) => (
    <Link href={href} onClick={() => setIsOpen(false)} aria-current={href === current.href ? "page" : undefined} className={linkStyle}>
      {label}
    </Link>
  );

  return (
    <div className="rounded-lg bg-white p-2 text-sm font-bold shadow-xl lg:sticky lg:top-4">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="admin-menu"
        onClick={() => setIsOpen(!isOpen)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 text-base lg:hidden"
      >
        <span><span className="sr-only">Menu, page actuelle : </span>{current.label}</span>
        <svg aria-hidden viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d={isOpen ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} />
        </svg>
      </button>
      <nav id="admin-menu" aria-label="Administration" className={`${isOpen ? "mt-2 border-t border-bark/20 pt-2" : "hidden"} lg:mt-0 lg:block lg:border-0 lg:pt-0`}>
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.href}>
              {renderLink(item)}
              {item.children && isInside(pathname, item.href) && (
                <ul className="ml-3 mt-1 space-y-1 border-l-2 border-bark/20 pl-2">
                  {item.children.map((child) => <li key={child.href}>{renderLink(child)}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <form action={signOutAdmin} className="mt-2 border-t border-bark/20 pt-2">
          <button type="submit" className={linkStyle}>Se déconnecter</button>
        </form>
      </nav>
    </div>
  );
}
