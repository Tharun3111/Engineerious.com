import { shareCard, SHARE_CARD_SIZE } from "@/lib/share-card";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export const runtime = "nodejs";
export const alt = `${SITE_NAME}: ${SITE_TAGLINE}`;
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";

export default function Image() {
  return shareCard({ badge: "AI news", kicker: "For engineers, tech leads, managers and the curious", title: SITE_TAGLINE, foot: "One story a day you should know" });
}
