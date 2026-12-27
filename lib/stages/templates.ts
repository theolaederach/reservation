import type { Pool, RowDataPacket } from "mysql2/promise";
import { formatShortDate } from "../format.ts";
import type { ApplicationLine } from "./applications.ts";

export const TEMPLATE_KINDS = ["accept", "reject"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];
export type Template = { subject: string; body: string };

/**
 * Read the email templates.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 *
 * Return :
 * The subject and text of each template, empty when missing (Promise<Record<TemplateKind, Template>>)
 */
export async function getTemplates(pool: Pool): Promise<Record<TemplateKind, Template>> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT type, subject, body FROM email_templates");
  const templates: Record<TemplateKind, Template> = { accept: { subject: "", body: "" }, reject: { subject: "", body: "" } };
  for (const row of rows) templates[row.type as TemplateKind] = { subject: row.subject, body: row.body };
  return templates;
}

/**
 * Save an email template.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * kind (TemplateKind): template to change.
 * template (Template): new subject and text.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveTemplate(pool: Pool, kind: TemplateKind, { subject, body }: Template): Promise<void> {
  await pool.query(
    "INSERT INTO email_templates (type, subject, body) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE subject = VALUES(subject), body = VALUES(body)",
    [kind, subject, body],
  );
}

/**
 * Replace the variables of a template, such as {PRENOM}.
 *
 * Args :
 * template (Template): subject and text with variables.
 * application (ApplicationLine): application that gives the values.
 *
 * Return :
 * The subject and text to send (Template)
 */
export function fillTemplate(template: Template, application: ApplicationLine): Template {
  const values: Record<string, string> = {
    PRENOM: application.firstName, NOM: application.lastName, EMAIL: application.email,
    DATE_DEBUT: formatShortDate(application.start), DATE_FIN: formatShortDate(application.end),
  };
  // One pass only, so a name that looks like a variable stays as typed
  const fill = (text: string): string => text.replace(/\{([A-Z_]+)\}/g, (variable, name: string) => values[name] ?? variable);
  return { subject: fill(template.subject), body: fill(template.body) };
}
