"use client";

import Image from "next/image";
import { useId, useRef } from "react";
import type { MouseEvent } from "react";

/**
 * Round button that opens the details of a programme choice in a small window.
 *
 * The browser handles the focus, the Escape key and the page behind the window.
 *
 * Args :
 * label (string): name of the choice.
 * details (string): what the choice contains.
 * photoUrl (string | null): photo of the choice, null for none.
 *
 * Return :
 * The button and its window (JSX.Element)
 */
export function OptionInfo({ label, details, photoUrl }: { label: string; details: string; photoUrl: string | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId: string = useId();

  // The content covers the whole window, so only a click outside targets the dialog itself
  const closeOutside = (event: MouseEvent<HTMLDialogElement>): void => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  };

  return (
    <>
      <button
        type="button"
        aria-label={`Informations : ${label}`}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="group pressable -my-1 flex size-11 shrink-0 cursor-pointer items-center justify-center"
      >
        <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-full border-2 border-bark font-heading text-sm font-bold leading-none text-bark group-hover:bg-bark group-hover:text-white">i</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClick={closeOutside}
        className="appear m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-lg bg-white text-black shadow-xl backdrop:bg-black/50"
      >
        <div>
          {/* Stays visible when a long text scrolls */}
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-white py-2 pl-5 pr-2">
            <h3 id={titleId} className="text-xl font-semibold tracking-[-0.03em]">{label}</h3>
            <button
              type="button"
              aria-label="Fermer"
              onClick={() => dialog.current?.close()}
              className="pressable flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-bark hover:bg-meadow-light"
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-5">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </button>
          </div>
          {photoUrl && (
            <div className="relative aspect-[3/2]">
              <Image src={photoUrl} alt="" fill sizes="(max-width: 480px) 100vw, 448px" className="object-cover" />
            </div>
          )}
          <p className="whitespace-pre-line p-5">{details}</p>
        </div>
      </dialog>
    </>
  );
}
