export type BookingErrorCode =
  | "activity_not_found"
  | "invalid_request"
  | "slot_unavailable"
  | "slot_too_close"
  | "no_rate"
  | "no_session"
  | "session_full"
  | "family_too_large"
  | "too_many_holds"
  | "hold_expired"
  | "reservation_not_found"
  | "move_not_allowed"
  | "adults_missing"
  | "too_many_unpaid"
  | "invoice_unavailable"
  | "voucher_unusable"
  | "voucher_too_late";

/** Expected refusal that the interface can explain to the customer. */
export class BookingError extends Error {
  readonly code: BookingErrorCode;

  constructor(code: BookingErrorCode) {
    super(code);
    this.name = "BookingError";
    this.code = code;
  }
}
