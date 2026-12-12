export const maskId = (id: string): string => `•••• •••• ${id.slice(-4)}`;

/** Removes anything that looks like a national ID number (9–12 digits, or the sandbox's DOC-0184) from log text. */
export const redact = (text: string): string =>
  text
    .replace(/(?<![\w-])\d{9,12}(?![\w-])/g, '[ID-REDACTED]')
    .replace(/(?<![\w-])DOC-\d{4,6}(?![\w-])/g, '[ID-REDACTED]')
    // Second line of defence for the sandbox API token: never let one reach a log line.
    .replace(/Bearer\s+\S+/gi, 'Bearer [TOKEN-REDACTED]')
    .replace(/camdx_[A-Za-z0-9_-]+/g, '[TOKEN-REDACTED]');

export const log = (service: string, message: string): void => {
  console.log(`${new Date().toISOString()} [${service}] ${redact(message)}`);
};
