type LogLevel = "info" | "warn" | "error";

/**
 * Copy the fields of an error, because error objects serialise to {}.
 *
 * Args :
 * error (Error): error to describe.
 *
 * Return :
 * The fields, with the original error when there is one (Record<string, unknown>)
 */
function describeError(error: Error): Record<string, unknown> {
  const details: Record<string, unknown> = { name: error.name, message: error.message, stack: error.stack };
  // A failed fetch only gives its real reason here, such as a refused connection
  if (error.cause instanceof Error) details.cause = describeError(error.cause);
  return details;
}

/**
 * Write one structured log line.
 *
 * Args :
 * level (LogLevel): severity of the event.
 * message (string): what happened.
 * context (Record<string, unknown>): extra details, without personal data.
 *
 * Return :
 * Nothing (void)
 */
function write(level: LogLevel, message: string, context: Record<string, unknown>): void {
  const details: Record<string, unknown> = { ...context };
  if (details.error instanceof Error) details.error = describeError(details.error);
  console[level](JSON.stringify({ time: new Date().toISOString(), level, message, ...details }));
}

export const logger = {
  info: (message: string, context: Record<string, unknown> = {}): void => write("info", message, context),
  warn: (message: string, context: Record<string, unknown> = {}): void => write("warn", message, context),
  error: (message: string, context: Record<string, unknown> = {}): void => write("error", message, context),
};
