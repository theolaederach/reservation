import type { Metadata } from "next";
import { connection } from "next/server";
import { changeTemplate } from "@/app/admin/stages/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field, TextArea } from "@/components/admin/fields";
import { requireAdmin } from "@/lib/admin-session";
import { getStagesPool } from "@/lib/db/stages-pool";
import { getTemplates, TEMPLATE_KINDS } from "@/lib/stages/templates";
import type { TemplateKind } from "@/lib/stages/templates";

export const instant = false;
export const metadata: Metadata = { title: "Modèles de courriel", robots: { index: false } };

const TITLES: Record<TemplateKind, string> = { accept: "Acceptation", reject: "Refus" };

/**
 * Templates of the answers to candidates.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminTemplatesPage() {
  await connection();
  await requireAdmin();
  const templates = await getTemplates(getStagesPool());

  return (
    <AdminPage title="Modèles de courriel">
      <Card>
        <p>
          Ces variables sont remplacées par les données de la candidature : {"{PRENOM}"}, {"{NOM}"}, {"{EMAIL}"}, {"{DATE_DEBUT}"} et{" "}
          {"{DATE_FIN}"}.
        </p>
      </Card>
      {TEMPLATE_KINDS.map((kind) => (
        <Card key={kind} title={TITLES[kind]}>
          <AdminForm action={changeTemplate.bind(null, kind)} submitLabel="Enregistrer le modèle" keepsValues>
            <Field label="Objet" name="subject" maxLength={500} defaultValue={templates[kind].subject} required />
            <TextArea label="Texte" name="body" rows={16} maxLength={10000} defaultValue={templates[kind].body} required />
          </AdminForm>
        </Card>
      ))}
    </AdminPage>
  );
}
