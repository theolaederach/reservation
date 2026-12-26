"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Time left before the held slot is freed.
 *
 * Args :
 * seconds (number): seconds left when the server rendered the page.
 *
 * Return :
 * The countdown (JSX.Element)
 */
export function Countdown({ seconds }: { seconds: number }) {
  const router = useRouter();
  const [left, setLeft] = useState<number>(seconds);

  useEffect(() => {
    // Count from the server's value, because the visitor's clock may be wrong
    const end: number = performance.now() + seconds * 1000;
    const timer = setInterval(() => {
      const remaining: number = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        clearInterval(timer);
        router.refresh();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [seconds, router]);

  return (
    <strong role="timer" className="tabular-nums">
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </strong>
  );
}
