import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { AdminError } from "./admin/forms.ts";
import type { Queryable } from "./booking/calendar.ts";
import { farmToday } from "./booking/time.ts";

export const MAX_BANNED_MESSAGE_LENGTH = 300;
export const MAX_REASON_LENGTH = 500;

/** Details that identify a person. An empty text is unknown and never compared. */
export type Identity = { name: string; email: string; phone: string };

export type Ban = Identity & { id: number; reason: string; createdAt: Date };

export type BannedReservation = { publicId: string; title: string; date: string; startMinute: number; name: string };

type IdentityKeys = { name: string | null; email: string | null; phone: string | null };

/**
 * Simplify a name, so that case, accents, hyphens and word order do not matter.
 *
 * Args :
 * name (string): first and last names, in any order.
 *
 * Return :
 * The sorted words, or null when there is none (string | null)
 */
export function toNameKey(name: string): string | null {
  // NFD separates each accent from its letter, then the accents are removed
  const plain: string = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words: string[] = plain.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.length > 0 ? words.sort().join(" ") : null;
}

/**
 * Write a phone number in one international form. A number without country code is Swiss.
 *
 * Args :
 * phone (string): number as it was typed.
 *
 * Return :
 * The digits with the country code, or null when there is none (string | null)
 */
export function toPhoneKey(phone: string): string | null {
  const digits: string = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) return digits.slice(2).replace(/^410/, "41");
  if (digits.startsWith("0")) return `41${digits.slice(1)}`;
  // "+41 (0)79" repeats the local zero after the country code
  return digits.replace(/^410/, "41");
}

/**
 * Compute the values to compare for a person.
 *
 * Args :
 * identity (Identity): details of the person.
 *
 * Return :
 * One value per detail, null when it is unknown (IdentityKeys)
 */
function toKeys(identity: Identity): IdentityKeys {
  return {
    name: toNameKey(identity.name), email: identity.email.trim().toLowerCase() || null, phone: toPhoneKey(identity.phone),
  };
}

/**
 * Convert a database row to a ban.
 *
 * Args :
 * row (RowDataPacket): row of the table bans.
 *
 * Return :
 * The ban (Ban)
 */
function toBan(row: RowDataPacket): Ban {
  return {
    id: row.id, name: row.name ?? "", email: row.email ?? "", phone: row.phone ?? "", reason: row.reason ?? "",
    // The pool returns date times as UTC texts
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`),
  };
}

/**
 * Find a ban that matches the name, the email or the phone of a person.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * identity (Identity): details of the person.
 *
 * Return :
 * The oldest matching ban, or null (Promise<Ban | null>)
 */
export async function findBan(db: Queryable, identity: Identity): Promise<Ban | null> {
  const keys: IdentityKeys = toKeys(identity);
  // A comparison with NULL is never true, so unknown details match nothing
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM bans WHERE name_key = ? OR email = ? OR phone_key = ? ORDER BY id LIMIT 1",
    [keys.name, keys.email, keys.phone],
  );
  return rows[0] ? toBan(rows[0]) : null;
}

/**
 * List every ban, latest first.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The bans (Promise<Ban[]>)
 */
export async function listBans(db: Queryable): Promise<Ban[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM bans ORDER BY id DESC");
  return rows.map(toBan);
}

/**
 * Ban a person.
 *
 * Args :
 * pool (Pool): database pool.
 * identity (Identity): normalised details, at least one of them filled.
 * reason (string): note for the farm only, may be empty.
 * now (Date): current instant.
 *
 * Return :
 * The identifier of the ban (Promise<number>)
 */
export async function createBan(pool: Pool, identity: Identity, reason: string, now: Date = new Date()): Promise<number> {
  const keys: IdentityKeys = toKeys(identity);
  if (identity.name && !keys.name) throw new AdminError("Indiquez un nom avec des lettres, ou laissez le champ vide.");
  if (!keys.name && !keys.email && !keys.phone) throw new AdminError("Indiquez au moins un nom, un courriel ou un téléphone.");
  const [same] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM bans WHERE name_key <=> ? AND email <=> ? AND phone_key <=> ?", [keys.name, keys.email, keys.phone],
  );
  if (same[0]) throw new AdminError("Cette personne est déjà dans la liste.");
  const [inserted] = await pool.query<ResultSetHeader>(
    "INSERT INTO bans (name, email, phone, name_key, phone_key, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [identity.name || null, keys.email, identity.phone || null, keys.name, keys.phone, reason || null, now],
  );
  return inserted.insertId;
}

/**
 * Remove a person from the list. Safe to repeat.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): ban to remove.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function deleteBan(pool: Pool, id: number): Promise<void> {
  await pool.query("DELETE FROM bans WHERE id = ?", [id]);
}

/**
 * Find the upcoming reservations of banned people. A ban never cancels them.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * bans (Ban[]): bans to check.
 * now (Date): current instant.
 *
 * Return :
 * The reservations of each ban that has some, by identifier of the ban (Promise<Map<number, BannedReservation[]>>)
 */
export async function listBannedUpcoming(db: Queryable, bans: Ban[], now: Date = new Date()): Promise<Map<number, BannedReservation[]>> {
  const found = new Map<number, BannedReservation[]>();
  if (bans.length === 0) return found;
  // A postponed reservation keeps its old date until the customer chooses another one
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT r.public_id, r.date, r.start_minute, r.contact_name, r.contact_email, r.contact_phone, a.title
     FROM reservations r JOIN activities a ON a.id = r.activity_id
     WHERE (r.status IN ('confirmed', 'awaiting_payment') AND r.date >= ?) OR r.status = 'to_reschedule'
     ORDER BY r.date, r.start_minute`,
    [farmToday(now)],
  );
  const people = rows.map((row) => ({
    keys: toKeys({ name: row.contact_name ?? "", email: row.contact_email ?? "", phone: row.contact_phone ?? "" }),
    reservation: {
      publicId: row.public_id, title: row.title, date: row.date, startMinute: row.start_minute, name: row.contact_name ?? "",
    } satisfies BannedReservation,
  }));
  for (const ban of bans) {
    const banned: IdentityKeys = toKeys(ban);
    const matches: BannedReservation[] = people
      .filter(({ keys }) =>
        (banned.name !== null && banned.name === keys.name) ||
        (banned.email !== null && banned.email === keys.email) ||
        (banned.phone !== null && banned.phone === keys.phone))
      .map(({ reservation }) => reservation);
    if (matches.length > 0) found.set(ban.id, matches);
  }
  return found;
}

/**
 * Read the message shown to a banned person.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The message (Promise<string>)
 */
export async function getBannedMessage(db: Queryable): Promise<string> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT banned_message FROM settings WHERE id = 1");
  if (!rows[0]) throw new Error("The settings row is missing");
  return rows[0].banned_message;
}

/**
 * Change the message shown to a banned person.
 *
 * Args :
 * pool (Pool): database pool.
 * message (string): new message, already checked.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveBannedMessage(pool: Pool, message: string): Promise<void> {
  await pool.query("UPDATE settings SET banned_message = ? WHERE id = 1", [message]);
}
