"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";

/** One thing the customer must do before a button works. A step that does not apply is left out of the list. */
export type Step = {
  id: string;
  // What is missing, null once it is done
  todo: string | null;
  // Short confirmation shown once it is done
  done: string;
};

type Phase = "todo" | "done" | "leaving";
type Line = { id: string; phase: Phase };

// Time during which a finished step stays visible, then time to fade away (see "step-line" in globals.css)
const DONE_VISIBLE_MS = 3_000;
const LEAVING_MS = 450;
// The tick is drawn before the line goes up
const MOVE_DELAY_MS = 300;
const MOVE_MS = 450;

// Two strokes of the same length: a cross, then the short and the long part of a tick
const STROKES: CSSProperties[] = [
  { "--cross-angle": "45deg", "--tick": "translate(4.75px, 10.25px) rotate(45deg) scaleX(0.44)" } as CSSProperties,
  { "--cross-angle": "-45deg", "--tick": "translate(9.75px, 8.25px) rotate(-49deg) scaleX(0.88)" } as CSSProperties,
];

/**
 * Tell if a step still blocks the button.
 *
 * Args :
 * steps (Step[]): steps of the form.
 *
 * Return :
 * True when something is missing (boolean)
 */
export function isBlocked(steps: Step[]): boolean {
  return steps.some((step) => step.todo !== null);
}

/**
 * Update the visible lines after a change of the steps.
 *
 * Args :
 * lines (Line[]): visible lines, the finished ones first, in the order they were finished.
 * steps (Step[]): current steps of the form.
 *
 * Return :
 * The new lines, or the same list when nothing changed (Line[])
 */
function updateLines(lines: Line[], steps: Step[]): Line[] {
  const isDone = (id: string): boolean => steps.some((step) => step.id === id && step.todo === null);
  const next: Line[] = [
    ...lines.filter((line) => line.phase !== "todo" && isDone(line.id)),
    ...lines.filter((line) => line.phase === "todo" && isDone(line.id)).map((line): Line => ({ id: line.id, phase: "done" })),
    // A step that was never missing has no line, so there is nothing to confirm
    ...steps.filter((step) => step.todo !== null).map((step): Line => ({ id: step.id, phase: "todo" })),
  ];
  const isSame: boolean = next.length === lines.length
    && next.every((line, index) => line.id === lines[index].id && line.phase === lines[index].phase);
  return isSame ? lines : next;
}

/**
 * Line of one step: a red cross that turns into a green tick, then fades away upwards.
 *
 * Args :
 * step (Step): step to show.
 * phase (Phase): state of the line.
 * order (number): place in the list.
 * onAdvance (function): called when the line must fade away, then disappear.
 *
 * Return :
 * The line (JSX.Element)
 */
function StepLine({ step, phase, order, onAdvance }: { step: Step; phase: Phase; order: number; onAdvance: (id: string) => void }) {
  const { id, todo, done } = step;

  useEffect(() => {
    if (phase === "todo") return;
    const timer = setTimeout(() => onAdvance(id), phase === "done" ? DONE_VISIBLE_MS : LEAVING_MS);
    // Undoing the step, or leaving the page, cancels the countdown
    return () => clearTimeout(timer);
  }, [id, phase, onAdvance]);

  return (
    // The order only changes on screen: moving the element itself would stop its animations
    <li data-step={id} data-phase={phase} style={{ order }} className="step-line">
      <div className={`flex min-h-0 items-start gap-2 overflow-hidden transition-colors duration-500 ${phase === "todo" ? "text-red-700" : "text-green-800"}`}>
        <svg aria-hidden="true" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="my-1 size-4 shrink-0">
          {STROKES.map((style, index) => (
            <line key={index} x1="-5.6" x2="5.6" vectorEffect="non-scaling-stroke" className="step-stroke" style={style} />
          ))}
        </svg>
        {/* A new key lets the confirmation fade in */}
        <span key={todo === null ? "done" : "todo"} className="appear py-0.5">{todo ?? done}</span>
      </div>
    </li>
  );
}

/**
 * What the customer still has to do, shown under a button that is greyed out. Finished steps go to the top, then disappear.
 *
 * Args :
 * id (string): identifier that the button refers to.
 * steps (Step[]): steps of the form, in the order of the page.
 *
 * Return :
 * The list (JSX.Element)
 */
export function RemainingSteps({ id, steps }: { id: string; steps: Step[] }) {
  const [savedLines, setLines] = useState<Line[]>([]);
  const list = useRef<HTMLUListElement>(null);
  const previous = useRef<Map<string, { top: number; isTodo: boolean }>>(new Map());
  const lines: Line[] = updateLines(savedLines, steps);
  if (lines !== savedLines) setLines(lines);

  const advance = useCallback((stepId: string): void => {
    setLines((current) => current.flatMap((line): Line[] => {
      if (line.id !== stepId) return [line];
      return line.phase === "done" ? [{ id: line.id, phase: "leaving" }] : [];
    }));
  }, []);

  // After a finished or undone step, slide each line from its previous place to the new one
  useLayoutEffect(() => {
    const elements: HTMLElement[] = [...(list.current?.querySelectorAll<HTMLElement>("[data-step]") ?? [])];
    const places = new Map(elements.map((element) => [
      element.dataset.step ?? "", { top: element.offsetTop, isTodo: element.dataset.phase === "todo" },
    ]));
    const hasChanged: boolean = [...places].some(([stepId, { isTodo }]) => (previous.current.get(stepId)?.isTodo ?? isTodo) !== isTodo);
    if (hasChanged && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const element of elements) {
        const before = previous.current.get(element.dataset.step ?? "");
        const offset: number = before ? before.top - element.offsetTop : 0;
        if (offset === 0) continue;
        element.animate([{ transform: `translateY(${offset}px)` }, { transform: "none" }], {
          duration: MOVE_MS, delay: MOVE_DELAY_MS, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "backwards",
        });
      }
    }
    previous.current = places;
  });

  return (
    <ul id={id} ref={list} role="status" className="relative mt-3 flex flex-col text-sm font-bold">
      {steps.map((step) => {
        const order: number = lines.findIndex((line) => line.id === step.id);
        return order === -1 ? null : <StepLine key={step.id} step={step} phase={lines[order].phase} order={order} onAdvance={advance} />;
      })}
    </ul>
  );
}
