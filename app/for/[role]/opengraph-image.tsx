import { notFound } from "next/navigation";

import { getRole, isRoleSlug, ROLES } from "@/lib/roles";
import { SHARE_CARD_SIZE, shareCard } from "@/lib/share-card";

export const alt = "AI news for your role on Engineerious";
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";
export const generateStaticParams = () => ROLES.map(({ slug }) => ({ role: slug }));

export default async function Image({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!isRoleSlug(role)) notFound();
  const { label, readers, intro } = getRole(role);
  return shareCard({ badge: "AI NEWS", kicker: label.toUpperCase(), title: `AI news for ${readers}`, foot: intro });
}
