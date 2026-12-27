import { notFound } from "next/navigation";

import { getModel } from "@/lib/model-queries";
import { bestRating, costPerThousand, formatPrice, labName } from "@/lib/models";
import { SHARE_CARD_SIZE, shareCard } from "@/lib/share-card";

export const alt = "An AI model on Engineerious";
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { model, error } = await getModel((await params).slug);
  if (error) throw new Error("The model could not be read.");
  if (!model) notFound();
  const cost = costPerThousand(model);
  const rating = bestRating(model, "overall");
  return shareCard({
    badge: "AI model",
    kicker: labName(model.lab),
    title: model.name,
    paper: "models",
    foot: [rating ? `Rated ${rating.rating}` : "Not rated yet", cost === null ? "no list price" : `${formatPrice(cost)} per 1,000 questions`].join(", "),
  });
}
