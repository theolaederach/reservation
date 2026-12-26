type LogLevel = "info" | "warn" | "error";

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
  // Error objects serialise to {} unless their fields are copied
  if (details.error instanceof Error) {
    details.error = { name: details.error.name, message: details.error.message, stack: details.error.stack };
  }
  console[level](JSON.stringify({ time: new Date().toISOString(), level, message, ...details }));
}

export const logger = {
  info: (message: string, context: Record<string, unknown> = {}): void => write("info", message, context),
  warn: (message: string, context: Record<string, unknown> = {}): void => write("warn", message, context),
  error: (message: string, context: Record<string, unknown> = {}): void => write("error", message, context),
};
