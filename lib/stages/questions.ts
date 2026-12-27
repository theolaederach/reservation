import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { AdminError } from "../admin/forms.ts";
import { withTransaction } from "../db/pool.ts";
import { MAX_ANSWER_LENGTH } from "./validation.ts";
import type { Question } from "./validation.ts";

const MAX_QUESTIONS = 30;

export type QuestionContent = Omit<Question, "id">;

/**
 * List the questions of the form, in page order.
 *
 * Args :
 * db (Pool | PoolConnection): pool or connection of the internship database.
 *
 * Return :
 * The questions (Promise<Question[]>)
 */
export async function listQuestions(db: Pool | PoolConnection): Promise<Question[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, label, help, placeholder, min_length FROM questions ORDER BY position, id");
  return rows.map((row) => ({ id: row.id, label: row.label, help: row.help, placeholder: row.placeholder, minLength: row.min_length }));
}

/**
 * Refuse a minimum length that no answer could reach.
 *
 * Args :
 * content (QuestionContent): content to check.
 *
 * Return :
 * Nothing, or an AdminError (void)
 */
function checkContent({ label, minLength }: QuestionContent): void {
  if (!label) throw new AdminError("Écrivez la question.");
  if (!Number.isInteger(minLength) || minLength < 0 || minLength > MAX_ANSWER_LENGTH) {
    throw new AdminError(`La longueur minimale va de 0 à ${MAX_ANSWER_LENGTH} caractères.`);
  }
}

/**
 * Add a question at the end of the form.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * content (QuestionContent): texts and minimum length.
 *
 * Return :
 * Nothing, or an AdminError when it is refused (Promise<void>)
 */
export async function addQuestion(pool: Pool, content: QuestionContent): Promise<void> {
  checkContent(content);
  if ((await listQuestions(pool)).length >= MAX_QUESTIONS) throw new AdminError(`Le formulaire est limité à ${MAX_QUESTIONS} questions.`);
  await pool.query(
    `INSERT INTO questions (label, help, placeholder, min_length, position)
     SELECT ?, ?, ?, ?, COALESCE(MAX(position), 0) + 1 FROM questions`,
    [content.label, content.help, content.placeholder, content.minLength],
  );
}

/**
 * Change a question. Applications already received keep the former text.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * id (number): identifier of the question.
 * content (QuestionContent): new texts and minimum length.
 *
 * Return :
 * Nothing, or an AdminError when it is refused (Promise<void>)
 */
export async function updateQuestion(pool: Pool, id: number, content: QuestionContent): Promise<void> {
  checkContent(content);
  const [result] = await pool.query<ResultSetHeader>(
    "UPDATE questions SET label = ?, help = ?, placeholder = ?, min_length = ? WHERE id = ?",
    [content.label, content.help, content.placeholder, content.minLength, id],
  );
  if (result.affectedRows === 0) throw new AdminError("Cette question n'existe plus.");
}

/**
 * Delete a question. Applications already received keep it with its answer.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * id (number): identifier of the question.
 *
 * Return :
 * Nothing, or an AdminError when it is refused (Promise<void>)
 */
export async function deleteQuestion(pool: Pool, id: number): Promise<void> {
  const questions: Question[] = await listQuestions(pool);
  if (!questions.some((question) => question.id === id)) throw new AdminError("Cette question n'existe plus.");
  if (questions.length === 1) throw new AdminError("Gardez au moins une question.");
  await pool.query("DELETE FROM questions WHERE id = ?", [id]);
}

/**
 * Move a question one place up or down.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * id (number): identifier of the question.
 * offset (-1 | 1): -1 to move up, 1 to move down.
 *
 * Return :
 * Nothing, or an AdminError when it cannot move (Promise<void>)
 */
export async function moveQuestion(pool: Pool, id: number, offset: -1 | 1): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const [rows] = await connection.query<RowDataPacket[]>("SELECT id FROM questions ORDER BY position, id FOR UPDATE");
    const ids: number[] = rows.map((row) => row.id);
    const index: number = ids.indexOf(id);
    const target: number = index + offset;
    if (index === -1) throw new AdminError("Cette question n'existe plus.");
    if (target < 0 || target >= ids.length) throw new AdminError("Cette question est déjà au bout de la liste.");
    [ids[index], ids[target]] = [ids[target], ids[index]];
    // Number the whole list again, so no position is shared or missing
    for (const [position, questionId] of ids.entries()) {
      await connection.query("UPDATE questions SET position = ? WHERE id = ?", [position + 1, questionId]);
    }
  });
}
