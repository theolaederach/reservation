"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { confirmOnSitePayment } from "@/app/admin/actions";
import { checkTicket, undoArrival } from "@/app/admin/ticket-actions";
import { AdminForm } from "@/components/admin/admin-form";
import { StatusBadge } from "@/components/status-badge";
import type { ActionResult } from "@/lib/admin/forms";
import type { ScanResult } from "@/lib/admin/tickets";
import type { Tone } from "@/lib/tone";

type Outcome = ScanResult | { status: "error" | "undone" };
type TicketResult = Extract<ScanResult, { message: string }>;

// A smaller picture is read faster, and a ticket still fills enough of it
const PICTURE_SIZE = 640;
const READ_DELAY_MS = 150;

const HEADINGS: Record<Outcome["status"], { label: string; tone: Tone }> = {
  accepted: { label: "Billet valable", tone: "good" },
  already_used: { label: "Billet déjà utilisé", tone: "bad" },
  other_day: { label: "Billet pour un autre jour", tone: "waiting" },
  refused: { label: "Billet refusé", tone: "bad" },
  voucher: { label: "Ceci est un bon", tone: "bad" },
  unknown: { label: "Billet inconnu", tone: "bad" },
  error: { label: "Vérification impossible", tone: "bad" },
  undone: { label: "Arrivée annulée", tone: "muted" },
};
const EXPLANATIONS: Record<Exclude<Outcome["status"], TicketResult["status"]>, string> = {
  voucher: "Un bon ne donne pas accès à une activité : le client doit d'abord réserver une date avec son code.",
  unknown: "Ce QR code n'est pas un billet de la ferme.",
  error: "Le site n'a pas répondu. Vérifiez la connexion, puis scannez de nouveau le billet.",
  undone: "Le billet est de nouveau valable.",
};

/**
 * Explain why the camera did not start.
 *
 * Args :
 * error (unknown): error given by the browser.
 *
 * Return :
 * The message (string)
 */
function explainCameraError(error: unknown): string {
  const name: string = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") return "L'accès à la caméra est refusé. Autorisez-la pour ce site dans les réglages du navigateur.";
  if (name === "NotFoundError") return "Aucune caméra n'est disponible sur cet appareil.";
  if (name === "NotReadableError") return "La caméra est déjà utilisée par une autre application.";
  return "La caméra n'a pas pu démarrer. Rechargez la page et réessayez.";
}

/**
 * Show the camera until a QR code is read. The pictures never leave the device, and closing it stops the camera.
 *
 * Args :
 * onRead (function): receives the text of the QR code.
 * onFailure (function): receives the reason when the camera does not work.
 *
 * Return :
 * The image of the camera (JSX.Element)
 */
function CameraReader({ onRead, onFailure }: { onRead: (text: string) => void; onFailure: (message: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const handleRead = useEffectEvent(onRead);
  const handleFailure = useEffectEvent(onFailure);

  useEffect(() => {
    let isStopped: boolean = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;

    const stop = (): void => {
      isStopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };

    const start = async (): Promise<void> => {
      // Browsers hide the camera from pages without HTTPS
      if (!navigator.mediaDevices) {
        handleFailure("La caméra ne fonctionne que sur une adresse sécurisée (https).");
        return;
      }
      try {
        const [{ default: readQrCode }, opened] = await Promise.all([
          import("jsqr"),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } }),
        ]);
        stream = opened;
        const element: HTMLVideoElement | null = video.current;
        const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        // The scanner may have been closed while the browser asked for permission
        if (isStopped || !element || !context) {
          stop();
          return;
        }
        element.srcObject = stream;
        await element.play();

        const read = (): void => {
          if (isStopped) return;
          const { videoWidth, videoHeight } = element;
          if (videoWidth > 0) {
            const scale: number = Math.min(1, PICTURE_SIZE / Math.max(videoWidth, videoHeight));
            const width: number = Math.round(videoWidth * scale);
            const height: number = Math.round(videoHeight * scale);
            context.canvas.width = width;
            context.canvas.height = height;
            context.drawImage(element, 0, 0, width, height);
            const text: string | undefined = readQrCode(context.getImageData(0, 0, width, height).data, width, height)?.data;
            if (text) {
              stop();
              handleRead(text);
              return;
            }
          }
          timer = window.setTimeout(read, READ_DELAY_MS);
        };
        read();
      } catch (error) {
        // Closing the scanner interrupts the start, which is not a failure
        if (isStopped) return;
        stop();
        console.error("Camera could not start", error);
        handleFailure(explainCameraError(error));
      }
    };

    void start();
    return stop;
  }, []);

  return (
    <div className="space-y-4">
      <video ref={video} muted playsInline aria-label="Image de la caméra" className="mx-auto aspect-square w-full max-w-sm rounded-md bg-black object-cover" />
      <p className="text-center text-sm">Placez le QR code du billet devant la caméra.</p>
    </div>
  );
}

/**
 * Show the ticket that was scanned, with the actions it still needs.
 *
 * Args :
 * result (TicketResult): answer of the server.
 * onChange (function): receives the result after a correction.
 *
 * Return :
 * The ticket (JSX.Element)
 */
function TicketDetails({ result, onChange }: { result: TicketResult; onChange: (outcome: Outcome) => void }) {
  const { status, ticket } = result;
  const isArrived: boolean = status === "accepted" || status === "already_used";

  const undo = async (): Promise<ActionResult> => {
    const answer: ActionResult = await undoArrival(ticket.publicId);
    if (answer.isOk) onChange({ status: "undone" });
    return answer;
  };
  const pay = async (paymentId: number): Promise<ActionResult> => {
    const answer: ActionResult = await confirmOnSitePayment(paymentId);
    if (answer.isOk) {
      const facts = ticket.facts.map(([label, value]): [string, string] => [label, label === "Paiement" ? "Payé sur place" : value]);
      onChange({ ...result, ticket: { ...ticket, facts, unpaid: null } });
    }
    return answer;
  };

  return (
    <div className="space-y-4">
      <p className="text-xl"><strong className="break-words">{ticket.name}</strong>, {ticket.people} pers.</p>
      {ticket.unpaid && isArrived && (
        <div className="space-y-3 rounded-md border-2 border-amber-500 bg-amber-50 p-4">
          <p className="text-lg font-bold">À payer sur place : {ticket.unpaid.amount}</p>
          <AdminForm action={pay.bind(null, ticket.unpaid.paymentId)} submitLabel="Marquer comme payé" />
        </div>
      )}
      <dl className="divide-y divide-bark/20">
        {ticket.facts.map(([label, value]) => (
          <div key={label} className="grid gap-1 py-2 sm:grid-cols-[9rem_1fr]">
            <dt className="font-bold">{label}</dt>
            <dd className="whitespace-pre-line break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p><Link href={`/admin/reservations/${ticket.publicId}`} className="underline">Ouvrir la réservation</Link></p>
      {isArrived && <AdminForm action={undo} submitLabel="Annuler l'arrivée" isDiscreet />}
    </div>
  );
}

/**
 * Scan the tickets of the customers with the camera. A valid ticket records the arrival at once.
 *
 * Return :
 * The scanner and the last result (JSX.Element)
 */
export function TicketScanner() {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [failure, setFailure] = useState<string>("");
  const [scannedText, setScannedText] = useState<string>("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [isPending, startTransition] = useTransition();

  const check = (text: string, acceptsOtherDay: boolean): void => {
    setIsOpen(false);
    setScannedText(text);
    startTransition(async () => {
      try {
        setOutcome((await checkTicket(text, acceptsOtherDay)) ?? { status: "error" });
      } catch (error) {
        console.error("Ticket could not be checked", error);
        setOutcome({ status: "error" });
      }
    });
  };
  const open = (): void => {
    setOutcome(null);
    setFailure("");
    setIsOpen(true);
  };
  const fail = (message: string): void => {
    setIsOpen(false);
    setFailure(message);
  };

  return (
    <div className="space-y-4">
      {isOpen && <CameraReader onRead={(text) => check(text, false)} onFailure={fail} />}
      <div role="status" className="space-y-4">
        {isPending && <p>Vérification du billet…</p>}
        {!isPending && outcome && (
          <>
            <p className="text-lg"><StatusBadge {...HEADINGS[outcome.status]} /></p>
            <p>{"message" in outcome ? outcome.message : EXPLANATIONS[outcome.status]}</p>
          </>
        )}
      </div>
      {!isPending && outcome?.status === "other_day" && (
        <button type="button" onClick={() => check(scannedText, true)} className="pressable rounded-md border border-bark px-6 py-2.5 text-bark hover:bg-bark hover:text-white">
          Accepter quand même
        </button>
      )}
      {!isPending && outcome && "ticket" in outcome && <TicketDetails result={outcome} onChange={setOutcome} />}
      {failure && <p role="alert" className="rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{failure}</p>}
      {isOpen ? (
        <button type="button" onClick={() => setIsOpen(false)} className="pressable rounded-md border border-bark px-6 py-2.5 text-bark hover:bg-bark hover:text-white">
          Fermer la caméra
        </button>
      ) : (
        <button type="button" onClick={open} disabled={isPending} className="pressable rounded-md bg-bark px-6 py-2.5 text-white hover:bg-bark-dark disabled:opacity-60">
          {outcome ? "Scanner un autre billet" : "Scanner un billet"}
        </button>
      )}
    </div>
  );
}
