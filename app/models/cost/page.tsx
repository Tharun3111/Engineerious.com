import type { Metadata } from "next";
import Link from "next/link";

import { CostCalculator } from "@/components/CostCalculator";
import { SourceCredits } from "@/components/ModelCredits";
import { PageHead } from "@/components/PageHead";
import { pricedModels } from "@/lib/model-cost";
import { getModels } from "@/lib/model-queries";

export const revalidate = 300;

const title = "AI model cost calculator";
const description = "Work out what an AI model costs per request, day, month and year from the lab's own prices, and find cheaper models rated as highly.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/models/cost" },
  openGraph: { title, description, url: "/models/cost" },
  twitter: { card: "summary_large_image", title, description },
};

export default async function CostPage() {
  const { models, error } = await getModels({ keepLastGood: true });
  const priced = pricedModels(models);

  return (
    <div className="space-y-12">
      <PageHead>
        <nav aria-label="Breadcrumb">
          <Link href="/models" className="inline-flex min-h-11 items-center text-[14px] text-accent hover:underline">All models</Link>
        </nav>
        <h1 className="font-display mt-2">What will an AI model cost you?</h1>
        <p className="mt-4 max-w-[58ch] text-pretty text-[18px] leading-7 text-muted">
          Describe your work once. See the bill at the lab&rsquo;s list price, and which cheaper models people rate as highly.
        </p>
      </PageHead>
      <div data-feed-state={error ? "error" : priced.length === 0 ? "empty" : "ok"}>
        {error ? (
          <p role="alert" className="card p-6">The prices could not load. Refresh the page to try again.</p>
        ) : priced.length === 0 ? (
          <p className="card p-6 text-muted">No prices yet. They appear here after the next daily update.</p>
        ) : (
          <CostCalculator models={priced} />
        )}
      </div>
      {priced.length > 0 && (
        <section aria-labelledby="credits-title" className="max-w-[58ch] text-[14px] leading-7 text-muted">
          <h2 id="credits-title" className="font-display mb-3 text-[18px] text-fg">Where the numbers come from</h2>
          <p>
            Costs are your numbers times the lab&rsquo;s list price. Ratings come from people who see two answers side by side and vote for
            the better one. They show what people prefer, not whether an answer is correct.
          </p>
          <SourceCredits ratedOn={models.find((model) => model.ratedOn)?.ratedOn ?? null} />
        </section>
      )}
    </div>
  );
}
