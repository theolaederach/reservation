import type { Metadata } from "next";
import { connection } from "next/server";
import { changePassword } from "@/app/admin/mot-de-passe/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field } from "@/components/admin/fields";
import { requireSignedInAdmin } from "@/lib/admin-session";
import type { AdminAccount } from "@/lib/auth/admin-accounts";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth/passwords";

export const instant = false;
export const metadata: Metadata = { title: "Mot de passe", robots: { index: false } };

/**
 * Password of the signed-in admin. A temporary password must be replaced here before anything else.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminPasswordPage() {
  await connection();
  const admin: AdminAccount = await requireSignedInAdmin();
  const limits = { minLength: MIN_PASSWORD_LENGTH, maxLength: MAX_PASSWORD_LENGTH, required: true };

  return (
    <AdminPage title="Mot de passe">
      <Card title={admin.mustChangePassword ? "Choisissez votre mot de passe" : "Changer de mot de passe"}>
        <AdminForm action={changePassword} submitLabel="Enregistrer" nextPath={admin.mustChangePassword ? "/admin" : undefined}>
          <p className="text-sm">
            {admin.mustChangePassword
              ? "Votre mot de passe actuel est provisoire. Remplacez-le pour ouvrir le panneau."
              : "Vos sessions ouvertes sur d'autres appareils seront fermées."}
          </p>
          {/* Tells password managers which account changes */}
          <input type="email" name="username" autoComplete="username" value={admin.email} readOnly hidden />
          <Field label="Mot de passe actuel" name="current" type="password" autoComplete="current-password" maxLength={MAX_PASSWORD_LENGTH} required />
          <Field label={`Nouveau mot de passe (${MIN_PASSWORD_LENGTH} caractères au minimum)`} name="next" type="password" autoComplete="new-password" {...limits} />
          <Field label="Nouveau mot de passe, une seconde fois" name="repeated" type="password" autoComplete="new-password" {...limits} />
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
