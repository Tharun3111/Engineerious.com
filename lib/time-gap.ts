/** "+45m", "+3h 10m", "+2d 4h" between two instants; null when they are the same minute. */
export function timeGap(from: string, to: string): string | null {
  const minutes = Math.round((Date.parse(to) - Date.parse(from)) / 60_000);
  if (minutes < 1) return null;
  const days = Math.floor(minutes / 1_440);
  const hours = Math.floor((minutes % 1_440) / 60);
  const rest = minutes % 60;
  if (days > 0) return hours > 0 ? `+${days}d ${hours}h` : `+${days}d`;
  if (hours > 0) return rest > 0 ? `+${hours}h ${rest}m` : `+${hours}h`;
  return `+${rest}m`;
}
