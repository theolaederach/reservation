import { Field, TextArea } from "@/components/admin/fields";
import { DEFAULT_MIN_LENGTH, MAX_ANSWER_LENGTH } from "@/lib/stages/validation";
import type { Question } from "@/lib/stages/validation";

/**
 * Fields that describe a question of the internship form.
 *
 * Args :
 * question (Question | undefined): question to edit, none for a new one.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function QuestionFields({ question }: { question?: Question }) {
  return (
    <>
      <TextArea label="Question" name="label" rows={2} maxLength={500} defaultValue={question?.label} required />
      <TextArea label="Explication sous la question (facultatif)" name="help" rows={2} maxLength={1000} defaultValue={question?.help} />
      <Field label="Exemple affiché dans le champ vide (facultatif)" name="placeholder" maxLength={300} defaultValue={question?.placeholder} />
      <Field
        label="Nombre minimal de caractères (0 : réponse facultative)" name="minLength" type="number" min={0} max={MAX_ANSWER_LENGTH}
        defaultValue={question?.minLength ?? DEFAULT_MIN_LENGTH} required
      />
    </>
  );
}
