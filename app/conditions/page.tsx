import type { Metadata } from "next";
import { formatDate } from "@/lib/format";
import { LEGAL_UPDATED_ON, PRIVACY, TERMS } from "@/lib/legal";
import type { LegalBlock, LegalSection } from "@/lib/legal";

export const metadata: Metadata = { title: "Conditions et confidentialité" };

/**
 * One paragraph, list or table of the legal texts.
 *
 * Args :
 * block (LegalBlock): content to show.
 *
 * Return :
 * The matching element (JSX.Element)
 */
function Block({ block }: { block: LegalBlock }) {
  if (block.kind === "text") return <p>{block.text}</p>;
  if (block.kind === "list") {
    return <ul className="list-disc space-y-2 pl-5">{block.items.map((item) => <li key={item}>{item}</li>)}</ul>;
  }
  return (
    <table className="w-full text-left text-sm">
      <thead>
        <tr>{block.head.map((cell) => <th key={cell} scope="col" className="border-b-2 border-bark py-2 pr-4">{cell}</th>)}</tr>
      </thead>
      <tbody>
        {block.rows.map((row) => (
          <tr key={row[0]}>{row.map((cell, index) => <td key={index} className="border-b border-bark/20 py-2 pr-4 align-top">{cell}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * One of the two legal texts, with its numbered sections.
 *
 * Args :
 * title (string): title of the text.
 * sections (LegalSection[]): sections in reading order.
 *
 * Return :
 * The text (JSX.Element)
 */
function LegalText({ title, sections }: { title: string; sections: LegalSection[] }) {
  return (
    <section className="mt-6 rounded-lg bg-white p-6 shadow-xl">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {sections.map((section, index) => (
        <section key={section.id} id={section.id} className="mt-6 space-y-3">
          <h3 className="text-lg font-semibold">{index + 1}. {section.title}</h3>
          {section.blocks.map((block, position) => <Block key={position} block={block} />)}
        </section>
      ))}
    </section>
  );
}

/**
 * Terms of the reservations and privacy policy. The texts are in lib/legal.ts.
 *
 * Return :
 * The page (JSX.Element)
 */
export default function ConditionsPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-4xl font-semibold text-bark-dark">Conditions et confidentialité</h1>
      <LegalText title="Conditions de réservation" sections={TERMS} />
      <LegalText title="Politique de confidentialité" sections={PRIVACY} />
      <p className="mt-6 text-sm">Dernière mise à jour : {formatDate(LEGAL_UPDATED_ON)}</p>
    </div>
  );
}
