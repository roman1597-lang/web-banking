// A transaction's time as the Dashboard shows it (dashboard.svg):
// "21 Nov 2026, 09:30". en-GB puts the day first; h23 is the 24-hour clock.

/** `iso` (the spec's date-time, UTC) in the viewer's time zone, or in
 * `timeZone` when given (tests pin it). */
export function formatWhen(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso));
}
