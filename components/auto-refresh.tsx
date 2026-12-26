"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Reload the page data every few seconds while a payment is being checked.
 *
 * Return :
 * Nothing visible (null)
 */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    let count: number = 0;
    const timer = setInterval(() => {
      count += 1;
      // Stop after two minutes, the page also offers a manual link
      if (count > 24) clearInterval(timer);
      else router.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
