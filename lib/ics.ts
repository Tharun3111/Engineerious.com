/** All-day entry in a calendar feed (RFC 5545). */
export type IcsEvent = { uid: string; date: string; summary: string; description: string; url: string };

const FOLD_BYTES = 75;

const escapeText = (value: string): string =>
  value
    .replace(/\r\n?/g, "\n")
    // The format forbids control characters, and one can break the whole feed.
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\n/g, "\\n");

/** Lines longer than 75 bytes continue on the next one after a space. Never splits a character. */
function fold(line: string): string {
  const lines: string[] = [];
  let current = "";
  for (const character of line) {
    if (Buffer.byteLength(current + character) > FOLD_BYTES) {
      lines.push(current);
      current = " ";
    }
    current += character;
  }
  return [...lines, current].join("\r\n");
}

const compact = (date: string) => date.replaceAll("-", "");

export function buildIcs({ name, description, events }: { name: string; description: string; events: readonly IcsEvent[] }): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Engineerious//AI news calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(name)}`,
    `X-WR-CALDESC:${escapeText(description)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
    ...events.flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${compact(event.date)}T000000Z`,
      // Without an end date, an all-day entry lasts exactly that day.
      `DTSTART;VALUE=DATE:${compact(event.date)}`,
      `SUMMARY:${escapeText(event.summary)}`,
      `DESCRIPTION:${escapeText(event.description)}`,
      `URL:${event.url}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ].map(fold).join("\r\n");
}
