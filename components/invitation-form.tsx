"use client";

import Image from "next/image";
import type { StaticImageData } from "next/image";
import { useState } from "react";
import partyPreview from "@/assets/invitations/party.webp";
import photosPreview from "@/assets/invitations/photos.webp";
import posterPreview from "@/assets/invitations/poster.webp";
import ticketPreview from "@/assets/invitations/ticket.webp";
import { FormField, INPUT_STYLE } from "@/components/form-field";
import type { InvitationPhoto } from "@/lib/invitations/content";
import { DEFAULT_STYLE, INVITATION_LIMITS, INVITATION_STYLES, PHOTOS_PER_CARD } from "@/lib/invitations/limits";
import type { InvitationStyle } from "@/lib/invitations/limits";

type Props = {
  // Address that answers with the PDF
  action: string;
  photos: InvitationPhoto[];
  initialPhotoIds: number[];
  message: string;
  phone: string;
  today: string;
  partyDate: string;
  privacyText: string;
  printText: string;
  submitLabel: string;
};

const PREVIEWS: Record<InvitationStyle, StaticImageData> = {
  party: partyPreview, photos: photosPreview, poster: posterPreview, ticket: ticketPreview,
};

/**
 * Form of the invitations. It opens the PDF in a new tab, so the typed texts stay here to correct them.
 *
 * Args :
 * props (Props): gallery, suggested values and texts of the farm.
 *
 * Return :
 * The form (JSX.Element)
 */
export function InvitationForm({
  action, photos, initialPhotoIds, message, phone, today, partyDate, privacyText, printText, submitLabel,
}: Props) {
  const [photoIds, setPhotoIds] = useState<number[]>(initialPhotoIds);
  const [cards, setCards] = useState<string>("10");
  const expected: number = Math.min(PHOTOS_PER_CARD, photos.length);
  const missing: number = expected - photoIds.length;
  const sheets: number = Math.ceil(Number(cards) / 2);

  // One photo too many takes the place of the oldest choice
  const togglePhoto = (id: number, isChecked: boolean): void =>
    setPhotoIds(isChecked ? [...photoIds, id].slice(-expected) : photoIds.filter((other) => other !== id));

  return (
    // A normal form keeps the texts out of the address, which logs and history would store
    <form action={action} method="post" target="_blank" className="space-y-6">
      <fieldset>
        <legend className="font-bold">Style des cartons</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {(Object.keys(INVITATION_STYLES) as InvitationStyle[]).map((style) => (
            <label key={style} className="cursor-pointer rounded-md border-2 border-bark/20 p-2 has-checked:border-bark has-checked:bg-meadow-light has-focus-visible:outline-2">
              <Image src={PREVIEWS[style]} alt="" sizes="(min-width: 640px) 300px, 100vw" className="h-auto w-full border border-bark/20" />
              <span className="mt-2 flex items-center gap-2">
                <input type="radio" name="style" value={style} defaultChecked={style === DEFAULT_STYLE} className="size-4 accent-bark" />
                {INVITATION_STYLES[style]}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <FormField id="childName" label="Prénom de l'enfant fêté">
          <input id="childName" name="childName" required maxLength={INVITATION_LIMITS.childName} autoComplete="off" className={INPUT_STYLE} />
        </FormField>
        <FormField id="age" label="Âge fêté">
          <input id="age" name="age" type="number" min={1} max={INVITATION_LIMITS.age} placeholder="Facultatif" className={INPUT_STYLE} />
        </FormField>
      </div>
      <FormField id="message" label="Votre message">
        <textarea id="message" name="message" rows={4} maxLength={INVITATION_LIMITS.message} defaultValue={message} aria-describedby="message-help" className={INPUT_STYLE} />
        <p id="message-help" className="mt-1 text-sm">{INVITATION_LIMITS.message} caractères au maximum. Les émojis ne s&apos;impriment pas.</p>
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="replyBefore" label="Réponse avant le (facultatif)">
          <input id="replyBefore" name="replyBefore" type="date" min={today} max={partyDate} className={INPUT_STYLE} />
        </FormField>
        <FormField id="replyPhone" label="Téléphone pour répondre (facultatif)">
          <input id="replyPhone" name="replyPhone" type="tel" maxLength={INVITATION_LIMITS.phone} defaultValue={phone} className={INPUT_STYLE} />
        </FormField>
      </div>

      {photos.length > 0 && (
        <fieldset>
          <legend className="font-bold">Vos {expected} photos</legend>
          <p className="mt-1 text-sm">Les animaux de votre programme sont en premier. Une nouvelle photo remplace la plus ancienne des {expected}.</p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {photos.map((photo) => {
              const isChecked: boolean = photoIds.includes(photo.id);
              return (
                <label key={photo.id} className="relative cursor-pointer rounded-md border-2 border-transparent p-2 text-center has-checked:border-bark has-checked:bg-meadow-light has-focus-visible:outline-2">
                  <Image src={photo.url} alt="" width={240} height={240} className="aspect-square w-full rounded-full object-cover" />
                  <input
                    type="checkbox"
                    name="photo"
                    value={photo.id}
                    checked={isChecked}
                    onChange={(event) => togglePhoto(photo.id, event.target.checked)}
                    className="absolute left-2 top-2 size-5 accent-bark"
                  />
                  <span className="mt-1 block text-sm">{photo.alt}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="max-w-48">
        <FormField id="cards" label="Nombre de cartons">
          <input id="cards" name="cards" type="number" required min={1} max={INVITATION_LIMITS.cards} value={cards} onChange={(event) => setCards(event.target.value)} className={INPUT_STYLE} />
        </FormField>
      </div>
      <div className="space-y-2 rounded-md bg-meadow-light p-4 text-sm">
        {sheets > 0 && <p className="font-bold">{sheets} {sheets > 1 ? "feuilles" : "feuille"} A4, 2 cartons par feuille.</p>}
        <p>{printText}</p>
      </div>
      <p className="text-sm">{privacyText}</p>
      {missing > 0 && <p role="status" className="text-sm font-bold text-red-900">Choisissez encore {missing} {missing > 1 ? "photos" : "photo"}.</p>}
      <button type="submit" disabled={missing > 0} className="pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark disabled:opacity-50">
        {submitLabel}
      </button>
    </form>
  );
}
