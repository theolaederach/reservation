import type { Metadata } from "next";
import { connection } from "next/server";
import { addAccount, removeAccount, resetPassword } from "@/app/admin/comptes/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field } from "@/components/admin/fields";
import { requireMainAdmin } from "@/lib/admin-session";
import { listAdminAccounts } from "@/lib/auth/admin-accounts";
import type { AdminAccount } from "@/lib/auth/admin-accounts";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth/passwords";
import { toFarmTime } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatShortDate } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Comptes", robots: { index: false } };

/**
 * Describe the state of an account.
 *
 * Args :
 * account (AdminAccount): account to describe.
 *
 * Return :
 * A short text (string)
 */
function describe(account: AdminAccount): string {
  if (account.isMain) return "Compte principal";
  if (!account.hasAccess) return "Ancien compte principal, sans accès";
  const since: string = `Créé le ${formatShortDate(toFarmTime(account.createdAt).date)}`;
  return account.mustChangePassword ? `${since}, mot de passe provisoire` : since;
}

/**
 * Accounts of the people who can open the panel. Only the main admin sees this page.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminAccountsPage() {
  await connection();
  await requireMainAdmin();
  const accounts: AdminAccount[] = await listAdminAccounts(getPool());
  // The browser must not fill in or replace the password of the main admin
  const passwordField = (
    <Field label={`Mot de passe provisoire (${MIN_PASSWORD_LENGTH} caractères au minimum)`} name="password" type="text" autoComplete="off" spellCheck={false} minLength={MIN_PASSWORD_LENGTH} maxLength={MAX_PASSWORD_LENGTH} required />
  );

  return (
    <AdminPage title="Comptes">
      <Card title="Ajouter un admin">
        <AdminForm action={addAccount} submitLabel="Créer le compte">
          <p className="text-sm">
            Transmettez vous-même le mot de passe : le site n&apos;envoie pas de message. La personne devra le remplacer à sa
            première connexion. Elle aura accès à tout le panneau, sauf à cette page.
          </p>
          <div className="grid items-end gap-4 sm:grid-cols-2">
            <Field label="Courriel" name="email" type="email" autoComplete="off" maxLength={254} required />
            {passwordField}
          </div>
        </AdminForm>
      </Card>
      <Card title="Comptes existants">
        <ul className="divide-y divide-bark/20">
          {accounts.map((account) => (
            <li key={account.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
              <div>
                <strong className="block break-all">{account.email}</strong>
                <p className="text-sm">{describe(account)}</p>
              </div>
              {!account.isMain && (
                <div className="flex flex-wrap items-start gap-3">
                  {account.hasAccess && (
                    <details className="min-w-0 grow">
                      <summary className="cursor-pointer py-2 text-sm underline">Mot de passe oublié</summary>
                      <div className="mt-2">
                        <AdminForm action={resetPassword.bind(null, account.id)} submitLabel="Remplacer le mot de passe" confirmation={`Remplacer le mot de passe de ${account.email} ? Ses sessions seront fermées.`} isDiscreet>
                          {passwordField}
                        </AdminForm>
                      </div>
                    </details>
                  )}
                  <AdminForm action={removeAccount.bind(null, account.id)} submitLabel="Supprimer" confirmation={`Supprimer le compte ${account.email} ? Son accès se ferme aussitôt.`} isDiscreet />
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </AdminPage>
  );
}
