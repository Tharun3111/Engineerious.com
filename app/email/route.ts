import { env } from "@/lib/env";

/**
 * The email tab at the foot of every page comes through here: the address may carry the
 * author's name, which shared pages do not show.
 */
export function GET(): Response {
  const headers = { "x-robots-tag": "noindex, nofollow" };
  const address = env.contactEmail?.trim();
  if (!address) return new Response("Not found", { status: 404, headers });
  return new Response(null, { status: 307, headers: { ...headers, location: `mailto:${address}` } });
}
