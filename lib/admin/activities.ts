import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import { isInvoiced } from "../booking/groups.ts";
import type { AdultRule } from "../booking/adults.ts";
import type { Audience } from "../booking/groups.ts";
import type { AgeCode, Rate } from "../booking/pricing.ts";
import { AGE_CODES } from "../booking/pricing.ts";
import { listOffered, listProgrammes, MAX_REQUIRED_OPTIONS } from "../booking/programmes.ts";
import type { Formula } from "../booking/programmes.ts";
import { getFormulas, getRates, toAdultRule, toExcludedAges } from "../booking/reservations.ts";
import { listOptions } from "../content/activities.ts";
import type { ActivityOption } from "../content/activities.ts";
import { withTransaction } from "../db/pool.ts";
import { formatDuration } from "../format.ts";
import { getInvoiceAccount } from "../invoices/invoices.ts";
import { AdminError } from "./forms.ts";

export type ActivityTexts = {
  title: string;
  slug: string;
  summary: string;
  description: string;
  priceNote: string;
};

export type ActivityLine = {
  id: number;
  slug: string;
  title: string;
  isActive: boolean;
};

export type EditableActivity = ActivityLine & ActivityTexts & {
  position: number;
  photoUrl: string | null;
  isPackage: boolean;
  // True when several families share a session
  isSession: boolean;
  audience: Audience;
  // Only for schools and childcare groups
  minNoticeHours: number | null;
  adultRule: AdultRule;
  groupNote: string;
  rates: Rate[];
  options: ActivityOption[];
  // One per duration, even when nothing was set for it
  formulas: Formula[];
  excludedAges: AgeCode[];
  advisedAge: number | null;
};

// Addresses used by the site itself, which would hide an activity with the same one
export const RESERVED_SLUGS: string[] = ["admin", "api", "bons", "conditions", "mes-reservations", "newsletter", "photos", "reservation", "stages"];
export const MAX_DURATION_MINUTES = 720;
// Longest text that explains a programme choice
export const MAX_DETAILS_LENGTH = 1000;
const MAX_PEOPLE = 999;

/**
 * List every activity, hidden ones included, in display order.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The activities (Promise<ActivityLine[]>)
 */
export async function listAllActivities(db: Queryable): Promise<ActivityLine[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, slug, title, is_active FROM activities ORDER BY position, id");
  return rows.map((row) => ({ id: row.id, slug: row.slug, title: row.title, isActive: Boolean(row.is_active) }));
}

/**
 * Read everything the admin can edit on one activity.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * id (number): activity to read.
 *
 * Return :
 * The activity, or null when it does not exist (Promise<EditableActivity | null>)
 */
export async function getEditableActivity(db: Queryable, id: number): Promise<EditableActivity | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM activities WHERE id = ?", [id]);
  const row: RowDataPacket | undefined = rows[0];
  if (!row) return null;
  const rates: Rate[] = await getRates(db, id);
  const formulas: Formula[] = await getFormulas(db, id);
  const durations: number[] = [...new Set(rates.map((rate) => rate.durationMinutes))].sort((a, b) => a - b);
  return {
    id, slug: row.slug, title: row.title, summary: row.summary, description: row.description,
    priceNote: row.price_note ?? "", photoUrl: row.photo_url, position: row.position,
    isActive: Boolean(row.is_active), isPackage: row.pricing_model === "package" || row.pricing_model === "per_person",
    isSession: row.session_capacity !== null,
    audience: row.audience, minNoticeHours: row.min_notice_hours, adultRule: toAdultRule(row), groupNote: row.group_note ?? "",
    rates: rates.sort((a, b) => a.minPeople - b.minPeople || a.durationMinutes - b.durationMinutes),
    options: await listOptions(db, id),
    formulas: durations.map((durationMinutes) =>
      formulas.find((formula) => formula.durationMinutes === durationMinutes)
        ?? { durationMinutes, requiredOptions: null, info: null, offersGift: false, pairs: [], doubleIds: [] }),
    excludedAges: toExcludedAges(row),
    advisedAge: row.advised_age,
  };
}

/**
 * Check the address of an activity.
 *
 * Args :
 * slug (string): address without the slash, such as "traite".
 *
 * Return :
 * Nothing, an unusable address throws an AdminError (void)
 */
export function validateSlug(slug: string): void {
  if (slug.length > 60 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new AdminError("L'adresse accepte des lettres minuscules sans accent, des chiffres et des tirets, par exemple traite-du-soir.");
  }
  if (RESERVED_SLUGS.includes(slug)) throw new AdminError(`L'adresse /${slug} est déjà utilisée par le site.`);
}

/**
 * Turn the refusal of a duplicate address into a clear message.
 *
 * Args :
 * error (unknown): error of the database.
 *
 * Return :
 * Never returns, always throws (never)
 */
function rethrowDuplicate(error: unknown): never {
  if ((error as { code?: string }).code === "ER_DUP_ENTRY") {
    throw new AdminError("Une autre activité utilise déjà cette adresse.");
  }
  throw error;
}

/**
 * Create a hidden activity at the end of the list.
 *
 * Args :
 * pool (Pool): database pool.
 * texts (ActivityTexts): texts and address.
 *
 * Return :
 * The identifier of the activity (Promise<number>)
 */
export async function createActivity(pool: Pool, texts: ActivityTexts): Promise<number> {
  validateSlug(texts.slug);
  try {
    const [inserted] = await pool.query<ResultSetHeader>(
      `INSERT INTO activities (slug, title, summary, description, price_note, pricing_model, is_active, position)
       SELECT ?, ?, ?, ?, ?, 'grid', FALSE, COALESCE(MAX(position), 0) + 1 FROM activities`,
      [texts.slug, texts.title, texts.summary, texts.description, texts.priceNote || null],
    );
    return inserted.insertId;
  } catch (error) {
    rethrowDuplicate(error);
  }
}

/**
 * Lock an activity until the end of the transaction, so changes apply one at a time.
 *
 * Args :
 * connection (PoolConnection): connection with an open transaction.
 * id (number): activity to lock.
 *
 * Return :
 * The row of the activity (Promise<RowDataPacket>)
 */
async function lockActivity(connection: PoolConnection, id: number): Promise<RowDataPacket> {
  const [rows] = await connection.query<RowDataPacket[]>("SELECT * FROM activities WHERE id = ? FOR UPDATE", [id]);
  if (!rows[0]) throw new AdminError("Cette activité n'existe plus.");
  return rows[0];
}

/**
 * Change the texts, address and place in the list.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to change.
 * texts (ActivityTexts): new texts and address.
 * position (number): place in the list, smallest first.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function updateActivityTexts(
  pool: Pool, id: number, texts: ActivityTexts, position: number,
): Promise<void> {
  validateSlug(texts.slug);
  try {
    await withTransaction(pool, async (connection) => {
      await lockActivity(connection, id);
      await connection.query(
        "UPDATE activities SET slug = ?, title = ?, summary = ?, description = ?, price_note = ?, position = ? WHERE id = ?",
        [texts.slug, texts.title, texts.summary, texts.description, texts.priceNote || null, position, id],
      );
    });
  } catch (error) {
    rethrowDuplicate(error);
  }
}

/**
 * Show or hide an activity on the public site.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to change.
 * isActive (boolean): true to publish it.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function setActivityVisibility(pool: Pool, id: number, isActive: boolean): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const row: RowDataPacket = await lockActivity(connection, id);
    if (isActive && isInvoiced(row.audience) && !(await getInvoiceAccount(connection)).iban) {
      throw new AdminError("Indiquez d'abord l'IBAN des factures dans les réglages.");
    }
    if (isActive && (await getRates(connection, id)).length === 0) {
      throw new AdminError("Ajoutez au moins un tarif avant de publier la page.");
    }
    await connection.query("UPDATE activities SET is_active = ? WHERE id = ?", [isActive, id]);
  });
}

/**
 * Delete an activity that was never booked, with its rates, options, hours and photos.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to delete.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function deleteActivity(pool: Pool, id: number): Promise<void> {
  try {
    await withTransaction(pool, async (connection) => {
      const row: RowDataPacket = await lockActivity(connection, id);
      if (row.session_capacity !== null || isInvoiced(row.audience)) throw new AdminError("Cette activité ne peut pas être supprimée. Masquez sa page.");
      const [options] = await connection.query<RowDataPacket[]>("SELECT photo_url FROM activity_options WHERE activity_id = ?", [id]);
      await connection.query("DELETE FROM activities WHERE id = ?", [id]);
      for (const { photo_url: url } of [row, ...options]) await deletePhoto(connection, url);
    });
  } catch (error) {
    // Reservations keep a link to their activity, abandoned ones included
    if ((error as { code?: string }).code === "ER_ROW_IS_REFERENCED_2") {
      throw new AdminError("Des réservations ou des bons sont liés à cette activité. Masquez-la au lieu de la supprimer.");
    }
    throw error;
  }
}

/**
 * Check that two rates apply to a same group size.
 *
 * Args :
 * a (Rate): first rate.
 * b (Rate): second rate.
 *
 * Return :
 * True when their group sizes overlap (boolean)
 */
const sharesGroup = (a: Rate, b: Rate): boolean => a.minPeople <= b.maxPeople && b.minPeople <= a.maxPeople;

/**
 * Check the rates of an activity, so each group has one clear price per duration.
 *
 * Args :
 * rates (Rate[]): rates to check.
 *
 * Return :
 * Nothing, an unusable rate throws an AdminError (void)
 */
export function validateRates(rates: Rate[]): void {
  if (rates.length > 100) throw new AdminError("Une activité accepte 100 tarifs au maximum.");
  rates.forEach((rate, index) => {
    const line: string = `Tarif ${index + 1}`;
    if (!(rate.minPeople >= 1 && rate.minPeople <= rate.maxPeople && rate.maxPeople <= MAX_PEOPLE)) {
      throw new AdminError(`${line} : indiquez un groupe valable, par exemple de 1 à 4 personnes.`);
    }
    if (!(rate.durationMinutes >= 15 && rate.durationMinutes <= MAX_DURATION_MINUTES)) {
      throw new AdminError(`${line} : choisissez une durée.`);
    }
    if (!(rate.baseCents > 0)) throw new AdminError(`${line} : indiquez un prix supérieur à 0, par exemple 80 ou 82.50.`);
    if (!(rate.extraChildCents >= 0 && rate.extraAdultCents >= 0)) {
      throw new AdminError(`${line} : indiquez les suppléments, 0 s'il n'y en a pas.`);
    }
    if (![rate.includedChildren, rate.includedAdults, rate.maxChildren ?? 0].every((count) => count <= MAX_PEOPLE)) {
      throw new AdminError(`${line} : vérifiez le nombre d'enfants et d'adultes.`);
    }
    if (rate.maxOptions !== undefined && !(rate.maxOptions >= 1 && rate.maxOptions <= 99)) {
      throw new AdminError(`${line} : le nombre de choix au maximum va de 1 à 99.`);
    }
    if ((rate.notice ?? "").length > 200) throw new AdminError(`${line} : la remarque dépasse 200 caractères.`);

    for (const other of rates.slice(0, index)) {
      if (!sharesGroup(rate, other)) continue;
      const otherLine: string = `${line} et tarif ${rates.indexOf(other) + 1}`;
      if (rate.durationMinutes === other.durationMinutes) {
        throw new AdminError(`${otherLine} : deux prix pour ${formatDuration(rate.durationMinutes)} et une même taille de groupe.`);
      }
      if (rate.isDefault && other.isDefault) {
        throw new AdminError(`${otherLine} : une seule durée peut être proposée d'office à un même groupe.`);
      }
    }
  });
}

/**
 * Replace every rate of an activity. Existing reservations keep their price.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to change.
 * isPackage (boolean): true when included people and supplements are used.
 * rates (Rate[]): new rates.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveRates(pool: Pool, id: number, isPackage: boolean, rates: Rate[]): Promise<void> {
  validateRates(rates);
  await withTransaction(pool, async (connection) => {
    const row: RowDataPacket = await lockActivity(connection, id);
    if (row.session_capacity !== null) throw new AdminError("Cette activité a un tarif par famille.");
    if (rates.length === 0 && row.is_active) throw new AdminError("Une page publiée a besoin d'au moins un tarif.");
    await connection.query("UPDATE activities SET pricing_model = ? WHERE id = ?", [isPackage ? "package" : "grid", id]);
    await connection.query("DELETE FROM rates WHERE activity_id = ?", [id]);
    if (rates.length === 0) return;
    await connection.query(
      `INSERT INTO rates
         (activity_id, duration_minutes, min_people, max_people, max_children, base_cents, minimum_cents,
          included_children, included_adults, extra_child_cents, extra_adult_cents, is_default, max_options, notice)
       VALUES ?`,
      [rates.map((rate) => [
        id, rate.durationMinutes, rate.minPeople, rate.maxPeople, rate.maxChildren, rate.baseCents, rate.minimumCents,
        rate.includedChildren, rate.includedAdults, rate.extraChildCents, rate.extraAdultCents, rate.isDefault, rate.maxOptions ?? null, rate.notice,
      ])],
    );
  });
}

/**
 * Change the adults required by an activity, and the note about the group.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to change.
 * rule (AdultRule): adults required for the children.
 * note (string): text shown under the choice of the group, empty for none.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveAdultRule(pool: Pool, id: number, rule: AdultRule, note: string): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const row: RowDataPacket = await lockActivity(connection, id);
    if (isInvoiced(row.audience)) throw new AdminError("Les groupes d'enfants ont leurs propres règles.");
    await connection.query("UPDATE activities SET children_per_adult = ?, guided_children = ?, group_note = ? WHERE id = ?", [
      rule.childrenPerAdult, rule.guidedChildren, note || null, id,
    ]);
  });
}

/**
 * Change the rules of an activity for schools or childcare groups.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to change.
 * minNoticeHours (number): hours of notice to book online.
 * childrenPerAdult (number | null): most children per adult, null when one adult is enough.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveGroupRules(
  pool: Pool, id: number, minNoticeHours: number, childrenPerAdult: number | null,
): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const row: RowDataPacket = await lockActivity(connection, id);
    if (!isInvoiced(row.audience)) throw new AdminError("Cette activité n'est pas réservée aux groupes d'enfants.");
    await connection.query("UPDATE activities SET min_notice_hours = ?, children_per_adult = ? WHERE id = ?", [
      minNoticeHours, childrenPerAdult, id,
    ]);
  });
}

/**
 * Choose the age bands that cannot book an activity online, and the advised minimum age.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to change.
 * excludedAges (AgeCode[]): refused age bands, empty to accept everybody.
 * advisedAge (number | null): age under which the activity is advised against, null for no advice.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveAges(
  pool: Pool, id: number, excludedAges: AgeCode[], advisedAge: number | null,
): Promise<void> {
  // Babies never count, so a group needs at least one other age band
  if (AGE_CODES.every((code) => code === "babies" || excludedAges.includes(code))) {
    throw new AdminError("Gardez au moins une tranche d'âge dès 1 an. Pour fermer l'activité, masquez sa page.");
  }
  await withTransaction(pool, async (connection) => {
    await lockActivity(connection, id);
    await connection.query("UPDATE activities SET excluded_ages = ?, advised_age = ? WHERE id = ?", [
      excludedAges.join(","), advisedAge, id,
    ]);
  });
}

/**
 * Replace the programme choices of an activity.
 *
 * A removed choice is only hidden, because past reservations still show it. For the same
 * reason, a changed label is a new choice.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to change.
 * labels (string[]): choices in display order, empty for none.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveOptions(pool: Pool, id: number, labels: string[]): Promise<void> {
  if (labels.length > 30) throw new AdminError("Le programme accepte 30 choix au maximum.");
  if (labels.some((label) => label.length > 120)) throw new AdminError("Un choix du programme dépasse 120 caractères.");
  await withTransaction(pool, async (connection) => {
    await lockActivity(connection, id);
    const [rows] = await connection.query<RowDataPacket[]>(
      "SELECT id, label FROM activity_options WHERE activity_id = ? ORDER BY is_active, id", [id],
    );
    const known: Map<string, number> = new Map(rows.map((row) => [row.label, row.id]));
    await connection.query("UPDATE activity_options SET is_active = FALSE WHERE activity_id = ?", [id]);
    for (const [index, label] of [...new Set(labels)].entries()) {
      const optionId: number | undefined = known.get(label);
      if (optionId === undefined) {
        await connection.query("INSERT INTO activity_options (activity_id, label, position) VALUES (?, ?, ?)", [id, label, index + 1]);
      } else {
        await connection.query("UPDATE activity_options SET is_active = TRUE, position = ? WHERE id = ?", [index + 1, optionId]);
      }
    }
  });
}

/**
 * Check that every choice of a formula can be booked.
 *
 * Args :
 * formula (Formula): formula to check.
 * labels (Map<number, string>): active choices of the activity.
 *
 * Return :
 * Nothing, a mistake throws an AdminError (void)
 */
function validateFormula(formula: Formula, labels: Map<number, string>): void {
  const duration: string = formatDuration(formula.durationMinutes);
  const { requiredOptions: size } = formula;
  if (formula.info !== null && formula.info.length > 300) throw new AdminError(`${duration} : le texte dépasse 300 caractères.`);
  if (![...formula.pairs.flat(), ...formula.doubleIds].every((id) => labels.has(id))) {
    throw new AdminError("Le programme a changé entre-temps. Rechargez la page.");
  }
  if (size === null) {
    if (formula.pairs.length > 0) throw new AdminError(`${duration} : indiquez le nombre d'activités, ou décochez toute la grille.`);
    return;
  }
  if (!(Number.isInteger(size) && size >= 1 && size <= MAX_REQUIRED_OPTIONS)) {
    throw new AdminError(`${duration} : le nombre d'activités va de 1 à ${MAX_REQUIRED_OPTIONS}.`);
  }
  const programmes: number[][] = listProgrammes(formula);
  if (programmes.length === 0) throw new AdminError(`${duration} : la grille ne permet aucun programme complet.`);
  // A ticked choice that never completes a programme would only confuse the customer
  const useless: number | undefined = listOffered(formula).find((id) => !programmes.some((programme) => programme.includes(id)));
  if (useless !== undefined) {
    throw new AdminError(`${duration} : « ${labels.get(useless)} » ne fait partie d'aucun programme de ${size} activités. Cochez d'autres cases ou retirez-la.`);
  }
}

/**
 * Replace the formulas of an activity: programmes allowed, text and gift of each duration.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to change.
 * formulas (Formula[]): one formula per duration.
 * closingIds (number[]): choices that must finish when the farm closes.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveProgrammes(pool: Pool, id: number, formulas: Formula[], closingIds: number[]): Promise<void> {
  await withTransaction(pool, async (connection) => {
    await lockActivity(connection, id);
    const [options] = await connection.query<RowDataPacket[]>(
      "SELECT id, label FROM activity_options WHERE activity_id = ? AND is_active", [id],
    );
    const labels: Map<number, string> = new Map(options.map((option) => [option.id, option.label]));
    for (const formula of formulas) validateFormula(formula, labels);

    // The pairs are deleted with their formula
    await connection.query("DELETE FROM activity_formulas WHERE activity_id = ?", [id]);
    for (const { durationMinutes, requiredOptions, info, offersGift, pairs } of formulas) {
      await connection.query(
        "INSERT INTO activity_formulas (activity_id, duration_minutes, required_options, info, offers_gift) VALUES (?, ?, ?, ?, ?)",
        [id, durationMinutes, requiredOptions, info || null, offersGift],
      );
      if (pairs.length === 0) continue;
      await connection.query(
        "INSERT IGNORE INTO option_pairs (activity_id, duration_minutes, first_option_id, second_option_id) VALUES ?",
        [pairs.map(([a, b]) => [id, durationMinutes, Math.min(a, b), Math.max(a, b)])],
      );
    }
    for (const option of options) {
      await connection.query("UPDATE activity_options SET ends_at_closing = ?, counts_double = ? WHERE id = ?", [
        closingIds.includes(option.id), formulas.some((formula) => formula.doubleIds.includes(option.id)), option.id,
      ]);
    }
  });
}

/**
 * Find an active choice of an activity and keep it locked until the end of the transaction.
 *
 * Args :
 * connection (PoolConnection): connection with an open transaction.
 * activityId (number): activity of the choice.
 * optionId (number): choice to find.
 *
 * Return :
 * The row, an unknown choice throws an AdminError (Promise<RowDataPacket>)
 */
async function lockOption(connection: PoolConnection, activityId: number, optionId: number): Promise<RowDataPacket> {
  const [rows] = await connection.query<RowDataPacket[]>(
    "SELECT photo_url FROM activity_options WHERE id = ? AND activity_id = ? AND is_active FOR UPDATE", [optionId, activityId],
  );
  if (!rows[0]) throw new AdminError("Le programme a changé entre-temps. Rechargez la page.");
  return rows[0];
}

/**
 * Change the text that explains a programme choice.
 *
 * Args :
 * pool (Pool): database pool.
 * activityId (number): activity of the choice.
 * optionId (number): choice to change.
 * details (string): text, empty to remove the information button.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveOptionDetails(pool: Pool, activityId: number, optionId: number, details: string): Promise<void> {
  await withTransaction(pool, async (connection) => {
    await lockOption(connection, activityId, optionId);
    await connection.query("UPDATE activity_options SET details = ? WHERE id = ?", [details || null, optionId]);
  });
}

/**
 * Replace or remove the photo of a programme choice.
 *
 * Args :
 * pool (Pool): database pool.
 * activityId (number): activity of the choice.
 * optionId (number): choice to change.
 * image (Buffer | null): prepared WebP image, null to remove the photo.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveOptionPhoto(pool: Pool, activityId: number, optionId: number, image: Buffer | null): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const row: RowDataPacket = await lockOption(connection, activityId, optionId);
    await connection.query("UPDATE activity_options SET photo_url = ? WHERE id = ?", [await insertPhoto(connection, image), optionId]);
    await deletePhoto(connection, row.photo_url);
  });
}

/**
 * Store a photo in the database.
 *
 * Args :
 * connection (PoolConnection): connection with an open transaction.
 * image (Buffer | null): prepared WebP image, null for none.
 *
 * Return :
 * The address of the photo, or null without image (Promise<string | null>)
 */
async function insertPhoto(connection: PoolConnection, image: Buffer | null): Promise<string | null> {
  if (!image) return null;
  // A new address for each photo lets browsers keep it forever
  const photoId: string = randomUUID();
  await connection.query("INSERT INTO photos (id, data) VALUES (?, ?)", [photoId, image]);
  return `/photos/${photoId}`;
}

/**
 * Delete a photo stored in the database. Photos of the main site are left alone.
 *
 * Args :
 * connection (PoolConnection): connection with an open transaction.
 * url (string | null): address of the photo.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function deletePhoto(connection: PoolConnection, url: string | null): Promise<void> {
  if (url?.startsWith("/photos/")) await connection.query("DELETE FROM photos WHERE id = ?", [url.slice("/photos/".length)]);
}

/**
 * Replace or remove the photo of an activity.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): activity to change.
 * image (Buffer | null): prepared WebP image, null to remove the photo.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function savePhoto(pool: Pool, id: number, image: Buffer | null): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const row: RowDataPacket = await lockActivity(connection, id);
    await connection.query("UPDATE activities SET photo_url = ? WHERE id = ?", [await insertPhoto(connection, image), id]);
    await deletePhoto(connection, row.photo_url);
  });
}

/**
 * Read a photo stored in the database.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * photoId (string): identifier of the photo.
 *
 * Return :
 * The WebP image, or null when it does not exist (Promise<Buffer | null>)
 */
export async function getPhoto(db: Queryable, photoId: string): Promise<Buffer | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT data FROM photos WHERE id = ?", [photoId]);
  return rows[0]?.data ?? null;
}
