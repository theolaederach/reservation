import { cookies } from "next/headers";
import { getPool } from "./db/pool";
import { readHolderToken } from "./holder-cookie";
import { findUsableVoucher } from "./vouchers/lookup";
import type { Voucher } from "./vouchers/lookup";

const COOKIE_NAME = "voucher";
const KEPT_SECONDS = 2 * 3600;

/**
 * Read the code that this browser entered.
 *
 * Return :
 * The code, or null when there is none (Promise<string | null>)
 */
export async function readVoucherCode(): Promise<string | null> {
  return (await cookies()).get(COOKIE_NAME)?.value ?? null;
}

/**
 * Remember a code while the customer chooses a slot. It never appears in an address, which logs would keep.
 *
 * Only works in a Server Action or Route Handler, where cookies can be written.
 *
 * Args :
 * code (string): valid code.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function writeVoucherCode(code: string): Promise<void> {
  (await cookies()).set(COOKIE_NAME, code, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: KEPT_SECONDS,
  });
}

/**
 * Forget the code of this browser.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function clearVoucherCode(): Promise<void> {
  (await cookies()).delete(COOKIE_NAME);
}

/**
 * Read the voucher that this browser entered, while it still works.
 *
 * Return :
 * The voucher, or null when there is none (Promise<Voucher | null>)
 */
export async function getCurrentVoucher(): Promise<Voucher | null> {
  const code: string | null = await readVoucherCode();
  if (!code) return null;
  const found = await findUsableVoucher(getPool(), code, await readHolderToken());
  return "voucher" in found ? found.voucher : null;
}
