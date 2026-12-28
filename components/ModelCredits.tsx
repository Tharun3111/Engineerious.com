import { longDate } from "@/lib/time";

const LINK = "text-accent underline underline-offset-2";

/** The ratings licence requires the credit and the note on changes. */
export function SourceCredits({ ratedOn }: { ratedOn: string | null }) {
  return (
    <p className="mt-3">
      Ratings: <a className={LINK} href="https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset">Arena leaderboard dataset</a>
      {ratedOn && <>, published {longDate(ratedOn)}</>}, used under{" "}
      <a className={LINK} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. We rounded them and matched them to models by
      name. Prices, limits and descriptions: <a className={LINK} href="https://models.dev">models.dev</a> (MIT licence). Check the
      lab&rsquo;s own page before you buy.
    </p>
  );
}

/** What the ratings and costs mean, and where they come from. */
export function ModelCredits({ ratedOn }: { ratedOn: string | null }) {
  return (
    <section aria-labelledby="credits-title" className="max-w-[58ch] text-[14px] leading-7 text-muted">
      <h2 id="credits-title" className="font-display mb-3 text-[18px] text-fg">How to read these numbers</h2>
      <p>
        <strong className="text-fg">Rating.</strong> People see two answers side by side and vote for the better one. It shows what
        people prefer, not whether an answer is correct. The bar shows the likely range; when two bars overlap, the votes
        may be too close to name a winner, so compare cost and try both on your own work. Each rating is for the best setting people voted on, such as High or Max, which can cost more and take longer.
      </p>
      <p className="mt-3">
        <strong className="text-fg">Cost.</strong> The price of 1,000 questions of about 750 words with answers of about 375 words, at the
        lab&rsquo;s own list price. Models that think before answering use more words than you see, so real bills can be higher.
      </p>
      <SourceCredits ratedOn={ratedOn} />
    </section>
  );
}
