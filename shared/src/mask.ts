export const maskId = (id: string): string => `•••• •••• ${id.slice(-4)}`;

/** Removes anything that looks like a national ID number (9–12 digits) from log text. */
export const redact = (text: string): string => text.replace(/(?<![\w-])\d{9,12}(?![\w-])/g, '[ID-REDACTED]');

export const log = (service: string, message: string): void => {
  console.log(`${new Date().toISOString()} [${service}] ${redact(message)}`);
};
