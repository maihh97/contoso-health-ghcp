export type LogLevel = "info" | "warn" | "error";

export type LogFields = Record<string, unknown>;

export interface Logger {
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

export type LogWriter = (line: string) => void;

function writeToStandardOutput(line: string): void {
  process.stdout.write(`${line}\n`);
}

/**
 * Creates a logger that writes one JSON object per line, for example
 * {"time":"2026-11-12T09:30:00.000Z","level":"info","msg":"claim status changed","claimRef":"CLM-001001"}.
 * Pass your own writer to capture the lines, for example in tests.
 */
export function createLogger(write: LogWriter = writeToStandardOutput): Logger {
  function log(level: LogLevel, message: string, fields: LogFields = {}): void {
    write(JSON.stringify({ time: new Date().toISOString(), level, msg: message, ...fields }));
  }

  return {
    info: (message, fields) => log("info", message, fields),
    warn: (message, fields) => log("warn", message, fields),
    error: (message, fields) => log("error", message, fields),
  };
}
