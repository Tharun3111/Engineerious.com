import { notFound } from "next/navigation";

import { getPaper } from "@/lib/paper-queries";
import { authorLine } from "@/lib/papers";
import { SHARE_CARD_SIZE, shareCard } from "@/lib/share-card";

export const alt = "An AI research paper on Engineerious";
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { paper, error } = await getPaper((await params).id);
  if (error) throw new Error("The paper could not be read.");
  if (!paper) notFound();
  return shareCard({
    badge: "Research",
    kicker: paper.summary ? "In plain words" : `arXiv ${paper.id}`,
    title: paper.title,
    paper: "research",
    foot: authorLine(paper.authors) || "Authors named on arXiv",
  });
}
