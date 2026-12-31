import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { hasInvitations, readInvitation, shortenOption, suggestPhotos } from "../lib/invitations/content.ts";
import type { InvitationContent, InvitationPhoto } from "../lib/invitations/content.ts";
import { INVITATION_STYLES } from "../lib/invitations/limits.ts";
import type { InvitationStyle } from "../lib/invitations/limits.ts";
import { buildInvitationPdf } from "../lib/invitations/pdf.ts";
import { fillText, INVITATION_TEXT_FIELDS } from "../lib/invitations/texts.ts";
import type { InvitationTexts } from "../lib/invitations/texts.ts";

const NOW = new Date("2027-01-11T09:00:00Z");
const PARTY = { date: "2027-01-16", startMinute: 810, endMinute: 1050, options: ["Visite complète de la ferme (2 h)", "Balade avec les alpagas"] };
const photo = (id: number, optionIds: number[] = []): InvitationPhoto => ({ id, url: `/photos/${id}`, alt: `Photo ${id}`, optionIds });
const PHOTOS: InvitationPhoto[] = [photo(1), photo(2), photo(3)];

/**
 * Fill in the form of the invitations.
 *
 * Args :
 * changes (Record<string, string | string[]>): differences from a correct form.
 *
 * Return :
 * The submitted form (FormData)
 */
function fill(changes: Record<string, string | string[]> = {}): FormData {
  const form = new FormData();
  const values = { style: "party", childName: "Léa", age: "7", message: "Viens !", replyBefore: "2027-01-14", replyPhone: "079 123 45 67", cards: "5", photo: ["1", "3"], ...changes };
  for (const [name, value] of Object.entries(values)) for (const item of [value].flat()) form.append(name, item);
  return form;
}

test("invitations exist until a confirmed party starts", () => {
  const reservation = { status: "confirmed", offersInvitations: true, date: "2027-01-16", startMinute: 810 } as const;
  assert.ok(hasInvitations(reservation, NOW));
  assert.ok(!hasInvitations({ ...reservation, offersInvitations: false }, NOW));
  assert.ok(!hasInvitations({ ...reservation, status: "to_reschedule" }, NOW));
  assert.ok(!hasInvitations(reservation, new Date("2027-01-16T12:30:00Z")));
});

test("a correct form is read, with its optional fields empty or not", () => {
  assert.deepEqual(readInvitation(fill(), PARTY, PHOTOS, NOW), {
    style: "party", childName: "Léa", age: 7, message: "Viens !", replyBefore: "2027-01-14", replyPhone: "079 123 45 67", cards: 5, photoIds: [1, 3],
  });
  const minimal: InvitationContent = readInvitation(fill({ age: "", message: "", replyBefore: "", replyPhone: "" }), PARTY, PHOTOS, NOW);
  assert.deepEqual([minimal.age, minimal.message, minimal.replyBefore, minimal.replyPhone], [null, "", null, ""]);
  // Browsers count a line break as one character, but send two
  assert.equal(readInvitation(fill({ message: "a\r\n".repeat(150) }), PARTY, PHOTOS, NOW).message.length, 299);
  // Without a gallery, the cards have no photo
  assert.deepEqual(readInvitation(fill({ photo: [] }), PARTY, [], NOW).photoIds, []);
});

test("a wrong form is refused", () => {
  const refused: Record<string, string | string[]>[] = [
    { style: "" }, { style: "toString" }, { childName: " " }, { childName: "🎉" }, { childName: "a".repeat(41) }, { age: "0" }, { age: "7.5" }, { age: "100" }, { message: "a".repeat(301) },
    { replyBefore: "2027-01-10" }, { replyBefore: "2027-01-17" }, { replyBefore: "demain" }, { replyPhone: "abc" },
    { cards: "0" }, { cards: "21" }, { cards: "" }, { photo: ["1"] }, { photo: ["1", "1"] }, { photo: ["1", "2", "3"] }, { photo: ["1", "9"] },
  ];
  for (const changes of refused) {
    assert.throws(() => readInvitation(fill(changes), PARTY, PHOTOS, NOW), { name: "InvitationError" }, JSON.stringify(changes));
  }
});

test("the suggested photos show different activities first", () => {
  assert.deepEqual(suggestPhotos([photo(1, [10]), photo(2, [10]), photo(3, [20]), photo(4)]), [1, 3]);
  assert.deepEqual(suggestPhotos([photo(1, [10]), photo(2, [10]), photo(3)]), [1, 2]);
  assert.deepEqual(suggestPhotos([photo(4), photo(5), photo(6)]), [4, 5]);
  assert.deepEqual(suggestPhotos([]), []);
});

test("texts are completed and shortened for the card", () => {
  assert.equal(fillText("{prénom} fête ses {âge} ans {autre}", { "{prénom}": "{âge} $&", "{âge}": "7" }), "{âge} $& fête ses 7 ans {autre}");
  assert.equal(shortenOption("Atelier laine (dès 7 ans)"), "Atelier laine");
  assert.equal(shortenOption("Sculpture de ballons"), "Sculpture de ballons");
});

test("two cards share a sheet with two sides, and photos are stored once", async () => {
  // The longest texts must still fit on their page
  const texts = Object.fromEntries(
    INVITATION_TEXT_FIELDS.map(([code, { maxLength }]) => [code, "Texte long ".repeat(40).slice(0, maxLength)]),
  ) as InvitationTexts;
  const picture: Buffer = await sharp({ create: { width: 900, height: 500, channels: 3, background: "#a3d252" } }).webp().toBuffer();
  const build = async (changes: Partial<InvitationContent>, photos: Buffer[] = [picture, picture]): Promise<string> => {
    const content: InvitationContent = {
      style: "party",
      childName: "Maximilien-Alexandre".repeat(2), age: 7, message: "Un long message. ".repeat(17), replyBefore: "2027-01-14", replyPhone: "079 123 45 67",
      cards: 1, photoIds: [], ...changes,
    };
    return (await buildInvitationPdf(PARTY, content, texts, photos)).toString("latin1");
  };
  const count = (pdf: string, pattern: RegExp): number => (pdf.match(pattern) ?? []).length;
  const PAGES = /\/Type \/Page\b/g;
  const PICTURES = /\/Filter \/DCTDecode/g;
  for (const style of Object.keys(INVITATION_STYLES) as InvitationStyle[]) {
    assert.equal(count(await build({ style }), PAGES), 2, style);
    assert.equal(count(await build({ style, cards: 2, age: null, message: "", replyBefore: null, replyPhone: "" }, []), PAGES), 2, style);
  }
  const many: string = await build({ cards: 5 });
  assert.equal(count(many, PAGES), 6);
  assert.equal(count(many, PICTURES), 2);
});
