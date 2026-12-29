import type { ReactNode } from "react";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { StatusBadge } from "@/components/status-badge";
import { getCurrentAdmin } from "@/lib/admin-session";
import type { AdminAccount } from "@/lib/auth/admin-accounts";
import type { Tone } from "@/lib/tone";

/**
 * Frame of the panel pages: navigation, title and content.
 *
 * Args :
 * title (string): title of the page.
 * children (ReactNode): content.
 *
 * Return :
 * The frame (Promise<JSX.Element>)
 */
export async function AdminPage({ title, children }: { title: string; children: ReactNode }) {
  const admin: AdminAccount | null = await getCurrentAdmin();
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
      <aside className="print:hidden"><AdminSidebar isMain={admin?.isMain ?? false} isLocked={admin?.mustChangePassword ?? true} /></aside>
      {/* Without a minimum of 0, wide content would push the page on small screens */}
      <div className="min-w-0">
        <h1 className="break-words text-4xl font-semibold text-bark-dark">{title}</h1>
        <div className="mt-6 space-y-6">{children}</div>
      </div>
    </div>
  );
}

/**
 * White card with an optional title.
 *
 * Args :
 * title (string | undefined): title of the card.
 * tone (Tone | undefined): colour of the title, when it is a state.
 * children (ReactNode): content.
 *
 * Return :
 * The card (JSX.Element)
 */
export function Card({ title, tone, children }: { title?: string; tone?: Tone; children: ReactNode }) {
  return (
    <section className="rounded-lg bg-white p-5 shadow-xl sm:p-6">
      {title && <h2 className="mb-4 text-xl font-semibold">{tone ? <StatusBadge tone={tone} label={title} /> : title}</h2>}
      {children}
    </section>
  );
}
