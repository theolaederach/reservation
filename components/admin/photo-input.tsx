"use client";

import type { ChangeEvent } from "react";
import { INPUT_STYLE } from "@/components/admin/fields";

/**
 * File field that refuses a photo too heavy for the server before sending it.
 *
 * Args :
 * maxBytes (number): largest accepted file.
 *
 * Return :
 * The field (JSX.Element)
 */
export function PhotoInput({ maxBytes }: { maxBytes: number }) {
  const check = (event: ChangeEvent<HTMLInputElement>): void => {
    const size: number = event.target.files?.[0]?.size ?? 0;
    event.target.setCustomValidity(size > maxBytes ? `Choisissez une photo de ${maxBytes / 1_000_000} Mo au maximum.` : "");
    event.target.reportValidity();
  };
  return (
    <label className="block text-sm font-bold">
      Nouvelle photo (JPEG, PNG ou WebP, {maxBytes / 1_000_000} Mo au maximum)
      <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required onChange={check} className={`${INPUT_STYLE} font-normal`} />
    </label>
  );
}
