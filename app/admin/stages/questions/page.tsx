import type { Metadata } from "next";
import { connection } from "next/server";
import { changeQuestion, createQuestion, removeQuestion, shiftQuestion } from "@/app/admin/stages/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { QuestionFields } from "@/components/stages/question-fields";
import { requireAdmin } from "@/lib/admin-session";
import { getStagesPool } from "@/lib/db/stages-pool";
import { listQuestions } from "@/lib/stages/questions";
import type { Question } from "@/lib/stages/validation";

export const instant = false;
export const metadata: Metadata = { title: "Questions de stage", robots: { index: false } };

/**
 * Questions of the internship form: texts, order, new ones.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminQuestionsPage() {
  await connection();
  await requireAdmin();
  const questions: Question[] = await listQuestions(getStagesPool());

  return (
    <AdminPage title="Questions du formulaire">
      <Card>
        <p>Les changements sont visibles tout de suite sur le site. Les candidatures déjà reçues gardent leurs questions et leurs réponses.</p>
      </Card>
      {questions.map((question, index) => (
        <Card key={question.id} title={`Question ${index + 1}`}>
          <AdminForm action={changeQuestion.bind(null, question.id)} submitLabel="Enregistrer" keepsValues>
            <QuestionFields question={question} />
          </AdminForm>
          <div className="mt-5 flex flex-wrap gap-3 border-t border-bark/20 pt-5">
            {index > 0 && <AdminForm action={shiftQuestion.bind(null, question.id, -1)} submitLabel="Monter" isDiscreet />}
            {index < questions.length - 1 && <AdminForm action={shiftQuestion.bind(null, question.id, 1)} submitLabel="Descendre" isDiscreet />}
            {questions.length > 1 && (
              <AdminForm action={removeQuestion.bind(null, question.id)} submitLabel="Supprimer" confirmation={`Supprimer la question « ${question.label} » ?`} isDiscreet />
            )}
          </div>
        </Card>
      ))}
      <Card title="Ajouter une question">
        <AdminForm action={createQuestion} submitLabel="Ajouter la question">
          <QuestionFields />
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
