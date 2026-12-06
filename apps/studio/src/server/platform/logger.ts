/**
 * Structured logging: a short static message plus fields, one JSON line per entry. Code gets a
 * `Logger` injected; only this module writes to the console.
 */
export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogFields = Readonly<Record<string, unknown>>;

export interface LogEntry {
  readonly level: LogLevel;
  readonly message: string;
  readonly fields: LogFields;
}

const RANK: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

function consoleSink(entry: LogEntry): void {
  const fields = Object.fromEntries(
    Object.entries(entry.fields).map(([key, value]) => [
      key,
      value instanceof Error ? { name: value.name, message: value.message } : value,
    ]),
  );
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level: entry.level,
    message: entry.message,
    ...fields,
  });
  if (entry.level === "error") console.error(line);
  else if (entry.level === "warn") console.warn(line);
  else console.log(line);
}

export class Logger {
  private readonly level: LogLevel;
  private readonly sink: (entry: LogEntry) => void;

  constructor(options: { level?: LogLevel; sink?: (entry: LogEntry) => void } = {}) {
    this.level = options.level ?? "info";
    this.sink = options.sink ?? consoleSink;
  }

  debug(message: string, fields: LogFields = {}): void {
    this.write("debug", message, fields);
  }

  info(message: string, fields: LogFields = {}): void {
    this.write("info", message, fields);
  }

  warn(message: string, fields: LogFields = {}): void {
    this.write("warn", message, fields);
  }

  error(message: string, fields: LogFields = {}): void {
    this.write("error", message, fields);
  }

  private write(level: LogLevel, message: string, fields: LogFields): void {
    if (RANK[level] >= RANK[this.level]) this.sink({ level, message, fields });
  }
}
