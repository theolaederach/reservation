import assert from "node:assert/strict";
import { test } from "node:test";
import { fillCancellationTemplate, readCancelledPeriod } from "../lib/admin/cancellation.ts";
import type { CancelledPeriod } from "../lib/admin/cancellation.ts";
import { AdminError } from "../lib/admin/forms.ts";
import { preparePhoto } from "../lib/admin/images.ts";
import { MAIL_BAND } from "../lib/mail/band.ts";
import { buildLoginCodeMail } from "../lib/mail/login-code.ts";
import type { Mail } from "../lib/mail/mailer.ts";
import { buildMailto } from "../lib/mail/mailto.ts";
import { buildNewsletterMail } from "../lib/mail/newsletter.ts";
import { validateButton } from "../lib/newsletter/newsletters.ts";
import { readDailyLimit } from "../lib/newsletter/send.ts";
import { readUnsubscribeLink, unsubscribeQuery } from "../lib/newsletter/subscription.ts";
import sharp from "sharp";

const NOW = new Date("2027-01-11T09:00:00Z");

/**
 * Read a period typed in the cancellation form.
 *
 * Args :
 * fields (Record<string, string>): names and values.
 *
 * Return :
 * The period (CancelledPeriod)
 */
function period(fields: Record<string, string>): CancelledPeriod {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return readCancelledPeriod(form, NOW);
}

test("a cancelled period is one slot or whole days", () => {
  assert.deepEqual(period({ du: "2027-01-15" }), { dateFrom: "2027-01-15", dateTo: "2027-01-15", startMinute: 0, endMinute: 1440 });
  assert.equal(period({ du: "2027-01-15", de: "10:00", a: "12:30" }).endMinute, 750);
  const refused: Record<string, string>[] = [
    { du: "" }, { du: "2027-01-10" }, { du: "2027-01-15", au: "2027-01-14" }, { du: "2027-01-15", au: "2027-02-15" },
    { du: "2027-01-15", de: "10:00" }, { du: "2027-01-15", de: "12:00", a: "10:00" },
  ];
  for (const fields of refused) assert.throws(() => period(fields), AdminError);
});

test("the prepared email hides the customers and keeps its text intact", () => {
  const body: string = "Été & hiver ?\nÀ bientôt = oui #1";
  const link: string = buildMailto({ to: "farm@example.com", bcc: ["a+b@example.com", "A+B@example.com", "", "c&d@example.com"], subject: "Annulé & reporté", body });
  const [address, query] = link.split("?");
  assert.equal(decodeURIComponent(address), "mailto:farm@example.com");
  const fields: Map<string, string> = new Map(query.split("&").map((field) => field.split("=") as [string, string]));
  assert.deepEqual(fields.get("bcc")?.split(",").map(decodeURIComponent), ["a+b@example.com", "c&d@example.com"]);
  assert.equal(decodeURIComponent(fields.get("subject") ?? ""), "Annulé & reporté");
  assert.equal(decodeURIComponent(fields.get("body") ?? ""), body.replace("\n", "\r\n"));
});

test("the cancellation template gets its date, hours and link", () => {
  const template = { subject: "{date}", body: "{heures} {lien} {autre}" };
  assert.deepEqual(fillCancellationTemplate(template, period({ du: "2027-01-15", de: "10:00", a: "12:00" }), "https://x.ch"), {
    subject: "vendredi 15 janvier 2027", body: "de 10h00 à 12h00 https://x.ch {autre}",
  });
  assert.match(fillCancellationTemplate(template, period({ du: "2027-01-15", au: "2027-01-16" }), "").body, /^toute la journée/);
});

test("a newsletter is escaped and can be left with a signed link", () => {
  const content = { subject: "Été", body: "<b>Un</b>\nDeux\n\nTrois", buttonLabel: "Voir", buttonUrl: "https://x.ch/?a=1&b=2", photoId: null };
  const mail: Mail = buildNewsletterMail(content, "a@example.com", 12);
  assert.ok(mail.html.includes("<p>&lt;b&gt;Un&lt;/b&gt;<br>Deux</p><p>Trois</p>"));
  assert.ok(mail.html.includes('href="https://x.ch/?a=1&amp;b=2"'));
  assert.ok(mail.html.includes(MAIL_BAND));
  const url = new URL(mail.headers?.["List-Unsubscribe"].slice(1, -1) ?? "");
  assert.equal(readUnsubscribeLink(url.searchParams.get("u"), url.searchParams.get("s")), 12);
  assert.ok(mail.text.includes(unsubscribeQuery(12)));
  // A test never carries the link of a subscriber
  assert.equal(buildNewsletterMail(content, "a@example.com", null).headers, undefined);
});

test("the email of a login code starts with the bands of the farm", () => {
  const mail: Mail = buildLoginCodeMail("a@example.com", "123456");
  assert.ok(mail.html.includes(MAIL_BAND) && mail.html.includes("123456"));
});

test("a changed unsubscribe link is refused", () => {
  const signature: string = new URLSearchParams(unsubscribeQuery(12)).get("s") ?? "";
  assert.equal(readUnsubscribeLink("12", signature), 12);
  for (const [user, sign] of [["13", signature], ["12", "0".repeat(64)], ["012", signature], [undefined, signature], ["12", [signature]]]) {
    assert.equal(readUnsubscribeLink(user, sign), null);
  }
});

test("a button needs a text and a secure link", () => {
  assert.deepEqual(validateButton("", ""), { buttonLabel: null, buttonUrl: null });
  assert.equal(validateButton("Voir", "https://x.ch").buttonUrl, "https://x.ch");
  for (const [label, url] of [["Voir", ""], ["", "https://x.ch"], ["Voir", "javascript:alert(1)"], ["Voir", "x.ch"]]) {
    assert.throws(() => validateButton(label, url), AdminError);
  }
});

test("the daily limit has a default and photos become JPEG", async () => {
  assert.deepEqual([readDailyLimit({}), readDailyLimit({ NEWSLETTER_DAILY_LIMIT: "0" }), readDailyLimit({ NEWSLETTER_DAILY_LIMIT: "x" })], [100, 0, 100]);
  const source: Buffer = await sharp({ create: { width: 8, height: 8, channels: 4, background: "#ff000000" } }).png().toBuffer();
  assert.equal((await sharp(await preparePhoto(source, "jpeg")).metadata()).format, "jpeg");
});
