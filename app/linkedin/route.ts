import { env } from "@/lib/env";

/**
 * The LinkedIn tab at the foot of every page comes through here: the profile's own address
 * carries the author's name, which shared pages do not show.
 */
export function GET(): Response {
  const headers = { "x-robots-tag": "noindex, nofollow" };
  if (!env.linkedinUrl) return new Response("Not found", { status: 404, headers });
  return new Response(null, { status: 307, headers: { ...headers, location: env.linkedinUrl } });
}
