import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import mysql from "mysql2/promise";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { AdminError } from "../lib/admin/forms.ts";
import { migrate } from "../lib/db/migrate.ts";
import { createPool } from "../lib/db/pool.ts";
import { buildStagesUrl, hasStagesConfig } from "../lib/db/stages-pool.ts";
import { buildMailto } from "../lib/mail/mailto.ts";
import { buildApplicationMail, buildCandidateMail, buildCandidateReminderMail } from "../lib/mail/stages.ts";
import {
  countApplications, createApplication, forgetCandidateVisitors, getApplication, listApplications, saveNotes, setApplicationStatus,
  TooManyApplicationsError,
} from "../lib/stages/applications.ts";
import type { Application } from "../lib/stages/applications.ts";
import { CvError, deleteCv, readCv, saveCv } from "../lib/stages/cv.ts";
import { addBlockedPeriod, deleteBlockedPeriod, listPeriods, listPublicPeriods } from "../lib/stages/periods.ts";
import { addQuestion, deleteQuestion, listQuestions, moveQuestion, updateQuestion } from "../lib/stages/questions.ts";
import { deleteExpiredApplications } from "../lib/stages/retention.ts";
import { fillTemplate, getTemplates, saveTemplate } from "../lib/stages/templates.ts";
import { computeAge, isOverlapping, listStepFields, readApplication, summariseQuestions, validateApplication } from "../lib/stages/validation.ts";
import type { ApplicationFields, FieldErrors, Question } from "../lib/stages/validation.ts";

const url: string = process.env.TEST_STAGES_DATABASE_URL ?? "";
const databaseName: string = url ? new URL(url).pathname.slice(1) : "";
// These tests erase the database, so refuse any other name
if (!databaseName.endsWith("_test")) throw new Error("TEST_STAGES_DATABASE_URL must name a database ending in _test");
process.env.APP_URL ??= "http://localhost:3000";

const TODAY = "2027-01-11";
const VISITOR = "a".repeat(64);
const ANSWER = "Une réponse assez longue pour le formulaire.";
const QUESTIONS: Question[] = [
  { id: 4, label: "Pourquoi ?", help: "", placeholder: "", minLength: 20 },
  { id: 2, label: "Permis ?", help: "", placeholder: "", minLength: 0 },
];
const FIELDS: ApplicationFields = {
  noSmoking: true, noVegetarian: true, noPet: true,
  firstName: "Marie", lastName: "Dupont", birthDate: "2007-05-04", email: "marie@example.com", phone: "+41 79 123 45 67",
  address: "Rue du Test 1, 1000 Lausanne, Suisse", nationality: "Suisse", motherTongue: "Français", frenchLevel: "", situation: "Autre",
  answers: [{ question: "Pourquoi ?", answer: ANSWER.repeat(3) }, { question: "Permis ?", answer: "" }],
  physical: true, rules: true, notTourist: true, startDate: "2027-03-01", endDate: "2027-03-29", consent: true,
};

let pool: Pool;
let directory: string;

before(async () => {
  const connection = await mysql.createConnection({ uri: url });
  await connection.query(`DROP DATABASE \`${databaseName}\``);
  await connection.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
  await connection.end();
  await migrate(url, path.join(import.meta.dirname, "../db/stages-migrations"));
  pool = createPool(url);
  directory = await mkdtemp(path.join(tmpdir(), "stages-"));
});

after(async () => {
  await pool.end();
  await rm(directory, { recursive: true });
});

beforeEach(async () => {
  await pool.query("DELETE FROM applications");
  await pool.query("DELETE FROM blocked_periods");
});

/**
 * Check a valid application after changing some fields.
 *
 * Args :
 * changes (Partial<ApplicationFields>): fields to replace.
 *
 * Return :
 * The names of the invalid fields (string[])
 */
function invalidFields(changes: Partial<ApplicationFields>): string[] {
  const errors: FieldErrors = validateApplication({ ...FIELDS, ...changes }, QUESTIONS, TODAY);
  return Object.keys(errors);
}

/**
 * Save an application and read it back.
 *
 * Args :
 * changes (Partial<ApplicationFields>): fields to replace.
 *
 * Return :
 * The saved application (Promise<Application>)
 */
async function save(changes: Partial<ApplicationFields> = {}): Promise<Application> {
  const application: Application | null = await getApplication(pool, await createApplication(pool, { ...FIELDS, ...changes }, null, null));
  assert.ok(application);
  return application;
}

test("the address of the internship database protects special characters", () => {
  const env = { DATABASE_URL: "mysql://a:b@db.example:3307/reservation", STAGES_DB_USER: "u", STAGES_DB_PASSWORD: "p&%@#/", STAGES_DB_NAME: "s" };
  const parsed = new URL(buildStagesUrl(env));
  assert.equal(decodeURIComponent(parsed.password), "p&%@#/");
  assert.equal(parsed.host, "db.example:3307");
  assert.equal(new URL(buildStagesUrl({ ...env, STAGES_DB_HOST: "other:3310" })).host, "other:3310");
  assert.throws(() => buildStagesUrl({ ...env, STAGES_DB_PASSWORD: "" }), /must be set together/);
  assert.equal(hasStagesConfig({ DATABASE_URL: env.DATABASE_URL }), false);
  assert.equal(hasStagesConfig({ STAGES_DB_NAME: "s" }), true);
});

test("a complete application is valid, and every required field is checked", () => {
  assert.deepEqual(invalidFields({}), []);
  const empty: ApplicationFields = readApplication(new FormData(), QUESTIONS);
  const names: string[] = listStepFields(QUESTIONS).flat().filter((name) => !["cv", "frenchLevel", "question-2"].includes(name));
  assert.deepEqual(Object.keys(validateApplication(empty, QUESTIONS, TODAY)).sort(), names.sort());
});

test("limits of the application form", () => {
  assert.equal(computeAge("2013-01-11", TODAY), 14);
  assert.equal(computeAge("2013-01-12", TODAY), 13);
  assert.deepEqual(invalidFields({ birthDate: "2013-01-11" }), []);
  assert.deepEqual(invalidFields({ birthDate: "2013-01-12" }), ["birthDate"]);
  assert.deepEqual(invalidFields({ startDate: "2027-01-14", endDate: "2027-02-04" }), []);
  assert.deepEqual(invalidFields({ startDate: "2027-01-13", endDate: "2027-02-04" }), ["startDate"]);
  assert.deepEqual(invalidFields({ endDate: "2027-03-21" }), ["endDate"]);
  assert.deepEqual(invalidFields({ endDate: "2027-06-01" }), []);
  assert.deepEqual(invalidFields({ endDate: "2027-06-02" }), ["endDate"]);
  assert.deepEqual(invalidFields({ endDate: "2027-02-30" }), ["endDate"]);
  const answers = (...texts: string[]) => ({ answers: texts.map((answer) => ({ question: "", answer })) });
  assert.deepEqual(invalidFields(answers("x".repeat(19), "x".repeat(3001))), ["question-4", "question-2"]);
  assert.deepEqual(invalidFields(answers("x".repeat(20), "Oui")), []);
  assert.deepEqual(invalidFields({ situation: "Pirate", email: "a@b" }), ["email", "situation"]);
  assert.deepEqual(invalidFields({ motherTongue: "Allemand" }), ["frenchLevel"]);
  assert.deepEqual(invalidFields({ motherTongue: "Allemand", frenchLevel: "B1" }), []);
});

test("periods overlap when they share a single day", () => {
  const period = { start: "2027-03-01", end: "2027-03-29" };
  assert.equal(isOverlapping(period, { start: "2027-03-29", end: "2027-04-30" }), true);
  assert.equal(isOverlapping(period, { start: "2027-03-30", end: "2027-04-30" }), false);
});

test("answers are saved in full, with their questions", async () => {
  const application: Application = await save();
  assert.deepEqual(application.answers, FIELDS.answers);
  assert.equal(application.start, "2027-03-01");
  assert.equal(application.status, "pending");
  assert.ok(Math.abs(Date.now() - application.submittedAt.getTime()) < 60_000);
});

test("a visitor sends 5 applications per hour at most, and is then forgotten", async () => {
  for (let count = 0; count < 5; count++) await createApplication(pool, FIELDS, null, VISITOR);
  await assert.rejects(createApplication(pool, FIELDS, null, VISITOR), TooManyApplicationsError);
  await createApplication(pool, FIELDS, null, "b".repeat(64));
  // An unknown address is shared by everyone, so it has no limit
  await createApplication(pool, FIELDS, null, null);

  await pool.query("UPDATE applications SET submitted_at = NOW() - INTERVAL 25 HOUR, updated_at = '2027-01-01 10:00:00' WHERE visitor_hash = ?", [VISITOR]);
  await forgetCandidateVisitors(pool);
  const [rows] = await pool.query<RowDataPacket[]>("SELECT visitor_hash, updated_at FROM applications ORDER BY id");
  assert.deepEqual(rows.map((row) => row.visitor_hash), [null, null, null, null, null, "b".repeat(64), null]);
  assert.equal(rows[0].updated_at, "2027-01-01 10:00:00");
});

test("accepting an overlapping application needs a second confirmation, even after a refusal", async () => {
  const first: Application = await save();
  const second: Application = await save({ startDate: "2027-03-29", endDate: "2027-04-30", firstName: "Paul" });
  assert.deepEqual(await setApplicationStatus(pool, first.id, "accepted"), []);
  // An application never overlaps itself
  assert.deepEqual(await setApplicationStatus(pool, first.id, "accepted"), []);
  assert.deepEqual(await setApplicationStatus(pool, second.id, "rejected"), []);
  assert.deepEqual((await setApplicationStatus(pool, second.id, "accepted")).map(({ id }) => id), [first.id]);
  assert.equal((await getApplication(pool, second.id))?.status, "rejected");
  assert.deepEqual(await setApplicationStatus(pool, second.id, "accepted", true), []);
  assert.deepEqual(await countApplications(pool), { pending: 0, accepted: 2, rejected: 0 });
  await assert.rejects(setApplicationStatus(pool, 999_999, "accepted"), AdminError);
});

test("applications are sorted by status and filtered", async () => {
  const rejected: Application = await save();
  const accepted: Application = await save();
  const pending: Application = await save();
  await setApplicationStatus(pool, rejected.id, "rejected");
  await setApplicationStatus(pool, accepted.id, "accepted");
  assert.deepEqual((await listApplications(pool)).lines.map(({ id }) => id), [pending.id, accepted.id, rejected.id]);
  assert.deepEqual((await listApplications(pool, "rejected")).lines.map(({ id }) => id), [rejected.id]);
  for (let index = 0; index < 20; index += 1) await save();
  const second = await listApplications(pool, null, 2);
  assert.deepEqual([second.lines.map(({ id }) => id), second.total, second.pageCount], [[pending.id, accepted.id, rejected.id], 23, 2]);
  await saveNotes(pool, pending.id, "À rappeler");
  assert.equal((await getApplication(pool, pending.id))?.notes, "À rappeler");
});

test("the public periods never name a candidate", async () => {
  await setApplicationStatus(pool, (await save()).id, "accepted");
  await save({ firstName: "Attente" });
  await addBlockedPeriod(pool, { label: "Vacances", start: "2027-02-01", end: "2027-02-07", color: "#f59e0b" });
  await addBlockedPeriod(pool, { label: "Passé", start: "2026-02-01", end: "2027-01-10", color: "#f59e0b" });
  const periods = await listPublicPeriods(pool, TODAY);
  assert.deepEqual(periods.map(({ label }) => label), ["Vacances", "Période réservée"]);
  assert.doesNotMatch(JSON.stringify(periods), /Marie|Dupont|Attente|"id"|kind/);

  await assert.rejects(addBlockedPeriod(pool, { label: "x", start: "2027-02-07", end: "2027-02-01", color: "#f59e0b" }), AdminError);
  await assert.rejects(addBlockedPeriod(pool, { label: "x", start: "2027-02-01", end: "2027-02-01", color: "red" }), AdminError);
  const blocked = (await listPeriods(pool, TODAY)).find(({ kind }) => kind === "blocked");
  assert.ok(blocked);
  await deleteBlockedPeriod(pool, blocked.id);
  await assert.rejects(deleteBlockedPeriod(pool, blocked.id), AdminError);
});

test("only real CVs are stored, under a random private name", async () => {
  const stored = await saveCv(directory, new File(["%PDF-1.7 test"], "Mon CV.PDF"));
  assert.match(stored.filename, /^cv-[0-9a-f-]{36}\.pdf$/);
  assert.equal(stored.originalName, "Mon CV.PDF");
  assert.equal((await stat(path.join(directory, stored.filename))).mode & 0o777, 0o600);
  assert.equal((await readCv(directory, stored.filename))?.toString(), "%PDF-1.7 test");

  for (const file of [
    new File(["<script>"], "cv.pdf"), new File(["%PDF-1.7"], "cv.exe"), new File(["%PDF-1.7"], "cv.docx"), new File([], "cv.pdf"),
    new File(["%PDF-", new Uint8Array(5 * 1024 * 1024)], "cv.pdf"),
  ]) await assert.rejects(saveCv(directory, file), CvError);
  assert.deepEqual(await readdir(directory), [stored.filename]);

  // A name with a path stays inside the folder
  assert.equal(await readCv(directory, "../../../../etc/passwd"), null);
  await deleteCv(directory, stored.filename);
  assert.equal(await readCv(directory, stored.filename), null);
});

test("applications are erased with their CVs once their time is over", async () => {
  const env = { STAGES_CV_DIR: directory };
  const add = async (status: string, endDate: string, rejectedOn: string | null = null): Promise<{ id: number; filename: string }> => {
    const cv = await saveCv(directory, new File(["%PDF-1.4 test"], "cv.pdf"));
    const id: number = await createApplication(pool, { ...FIELDS, startDate: "2025-01-01", endDate }, cv, null);
    await pool.query("UPDATE applications SET status = ?, rejected_on = ? WHERE id = ?", [status, rejectedOn, id]);
    return { id, filename: cv.filename };
  };
  const expired = [
    await add("rejected", "2027-12-01", "2026-07-10"), await add("pending", "2026-07-10"), await add("accepted", "2026-01-10"),
  ];
  const kept = [
    await add("rejected", "2025-02-01", "2026-07-11"), await add("pending", "2026-07-11"), await add("accepted", "2026-01-11"),
  ];
  // A CV that is already missing does not keep its application
  await deleteCv(directory, expired[0].filename);

  // Without the folder, nothing with a CV is erased and the next run tries again
  assert.deepEqual(await deleteExpiredApplications(pool, TODAY, {}), { deleted: 0, failed: 3 });
  assert.deepEqual(await deleteExpiredApplications(pool, TODAY, env), { deleted: 3, failed: 0 });
  assert.deepEqual(await deleteExpiredApplications(pool, TODAY, env), { deleted: 0, failed: 0 });
  for (const { id, filename } of expired) {
    assert.equal(await getApplication(pool, id), null);
    assert.equal(await readCv(directory, filename), null);
  }
  for (const { id, filename } of kept) {
    assert.ok(await getApplication(pool, id));
    assert.ok(await readCv(directory, filename));
  }
});

test("only a refusal has a date, and refusing again keeps the first one", async () => {
  const id: number = await createApplication(pool, FIELDS, null, null);
  const readDate = async (): Promise<string | null> => {
    const [rows] = await pool.query<RowDataPacket[]>("SELECT rejected_on FROM applications WHERE id = ?", [id]);
    return rows[0].rejected_on;
  };
  await setApplicationStatus(pool, id, "rejected");
  assert.ok(await readDate());
  await pool.query("UPDATE applications SET rejected_on = '2026-01-01' WHERE id = ?", [id]);
  await setApplicationStatus(pool, id, "rejected");
  assert.equal(await readDate(), "2026-01-01");
  await setApplicationStatus(pool, id, "pending");
  assert.equal(await readDate(), null);
});

test("templates are filled once and survive another migration", async () => {
  const template = { subject: "Bonjour {PRENOM} {INCONNU}", body: "{NOM}, du {DATE_DEBUT} au {DATE_FIN}, {EMAIL}" };
  await saveTemplate(pool, "accept", template);
  const [file] = await readdir(path.join(import.meta.dirname, "../db/stages-migrations"));
  // The production database already has tables, but no record of this migration
  await pool.query("DELETE FROM schema_migrations WHERE name = ?", [file]);
  await migrate(url, path.join(import.meta.dirname, "../db/stages-migrations"));
  assert.deepEqual((await getTemplates(pool)).accept, template);
  assert.match((await getTemplates(pool)).reject.body, /\{PRENOM\}/);

  const application: Application = await save({ firstName: "{NOM}", lastName: "$&" });
  assert.deepEqual(fillTemplate(template, application), {
    subject: "Bonjour {NOM} {INCONNU}", body: "$&, du 01.03.2027 au 29.03.2027, marie@example.com",
  });
});

test("emails escape the texts of candidates and reach the right person", async () => {
  const fields: ApplicationFields = { ...FIELDS, firstName: "<b>Marie</b>", answers: [{ question: "<script>1</script>", answer: "<script>alert(1)</script>" }] };
  const farmMail = buildApplicationMail(7, fields, "<cv>.pdf", "farm@example.com");
  assert.doesNotMatch(farmMail.html, /<script|<b>|<cv>/);
  assert.equal(farmMail.replyTo, FIELDS.email);
  assert.match(farmMail.text, /\/admin\/stages\/7/);
  const candidateMail = buildCandidateMail(fields);
  assert.equal(candidateMail.to, FIELDS.email);
  assert.doesNotMatch(candidateMail.html, /<b>/);
  assert.doesNotMatch(buildCandidateReminderMail(await save(), "Bonjour\n<img src=x>").html, /<img/);
});

test("a draft without hidden recipients has no empty Bcc", () => {
  assert.doesNotMatch(buildMailto({ to: "a@example.com", bcc: [], subject: "x", body: "y" }), /bcc/);
  assert.match(buildMailto({ to: "a@example.com", bcc: ["b@example.com"], subject: "x", body: "y" }), /\?bcc=b%40example\.com&subject=x/);
});

test("questions are edited, added, ordered and deleted", async () => {
  const labels = async (): Promise<string[]> => (await listQuestions(pool)).map(({ label }) => label);
  const initial: Question[] = await listQuestions(pool);
  assert.equal(initial.length, 6);
  const content = { label: "Avez-vous le permis ?", help: "", placeholder: "", minLength: 0 };
  await addQuestion(pool, content);
  const added: Question | undefined = (await listQuestions(pool)).at(-1);
  assert.ok(added);
  assert.equal(added.label, content.label);

  await updateQuestion(pool, added.id, { ...content, label: "Permis ?" });
  await moveQuestion(pool, added.id, -1);
  assert.deepEqual((await labels()).slice(-2), ["Permis ?", initial[5].label]);
  assert.notEqual(summariseQuestions(await listQuestions(pool)), summariseQuestions(initial));
  await assert.rejects(moveQuestion(pool, initial[0].id, -1), AdminError);
  await assert.rejects(addQuestion(pool, { ...content, minLength: 3001 }), AdminError);
  await assert.rejects(updateQuestion(pool, 999_999, content), AdminError);

  // An application keeps its questions, whatever happens to the form
  const application: Application = await save();
  for (const { id } of initial) await deleteQuestion(pool, id);
  await assert.rejects(deleteQuestion(pool, added.id), AdminError);
  assert.deepEqual((await getApplication(pool, application.id))?.answers, FIELDS.answers);
});

test("applications of the former site keep their answers", async () => {
  const { id } = await save();
  await pool.query("UPDATE applications SET answers = NULL, q1_understanding = 'Première', q6_why_us = 'Dernière' WHERE id = ?", [id]);
  const answers = (await getApplication(pool, id))?.answers ?? [];
  assert.equal(answers.length, 6);
  assert.match(answers[0].question, /compris du stage/);
  assert.deepEqual([answers[0].answer, answers[5].answer], ["Première", "Dernière"]);
});
