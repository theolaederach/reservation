"use server";

import { readText } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { runAction } from "@/lib/admin/run-action";
import { requireMainAdmin } from "@/lib/admin-session";
import { createAdminAccount, deleteAdminAccount, resetAdminPassword } from "@/lib/auth/admin-accounts";
import { readPassword } from "@/lib/auth/read-password";
import { getPool } from "@/lib/db/pool";

/**
 * Create an admin account.
 *
 * Args :
 * form (FormData): address and temporary password.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function addAccount(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await createAdminAccount(getPool(), readText(form, "email"), readPassword(form, "password"));
    return "Compte créé. Transmettez l'adresse et le mot de passe provisoire à la personne.";
  }, requireMainAdmin);
}

/**
 * Give a new temporary password to an admin.
 *
 * Args :
 * id (number): account to change.
 * form (FormData): temporary password.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function resetPassword(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await resetAdminPassword(getPool(), Number(id), readPassword(form, "password"));
    return "Mot de passe provisoire enregistré. Transmettez-le à la personne.";
  }, requireMainAdmin);
}

/**
 * Delete an admin account.
 *
 * Args :
 * id (number): account to delete.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function removeAccount(id: number): Promise<ActionResult> {
  return runAction(async () => {
    await deleteAdminAccount(getPool(), Number(id));
    return "Compte supprimé.";
  }, requireMainAdmin);
}
