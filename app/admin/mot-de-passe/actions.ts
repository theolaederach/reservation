"use server";

import { AdminError } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { runAction } from "@/lib/admin/run-action";
import { readAdminToken, requireSignedInAdmin } from "@/lib/admin-session";
import { changeAdminPassword } from "@/lib/auth/admin-accounts";
import { readPassword } from "@/lib/auth/read-password";
import { getPool } from "@/lib/db/pool";

/**
 * Replace the password of the signed-in admin.
 *
 * Args :
 * form (FormData): current password, and the new one twice.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function changePassword(form: FormData): Promise<ActionResult> {
  return runAction(async (admin) => {
    const next: string = readPassword(form, "next");
    if (next !== readPassword(form, "repeated")) throw new AdminError("Les deux nouveaux mots de passe sont différents.");
    await changeAdminPassword(getPool(), admin.id, (await readAdminToken()) ?? "", { current: readPassword(form, "current"), next });
    return "Mot de passe modifié. Vos autres sessions sont fermées.";
  }, requireSignedInAdmin);
}
