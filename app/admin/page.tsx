import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { AiCurationQueue } from "@/components/AiCurationQueue";
import {
  DigestQueue,
  PendingItemsQueue,
  RepurposeQueue,
  SubmissionsQueue,
} from "@/components/AdminQueue";
import { DailyDigestEditor } from "@/components/DailyDigestEditor";
import { ExplanationControls } from "@/components/ExplanationControls";
import { ListingControls } from "@/components/ListingControls";
import { StoryQueue } from "@/components/StoryQueue";
import {
  NewsletterQueue,
  SubscriberDeliveryQueue,
} from "@/components/NewsletterQueue";
import { authorizeAdmin } from "@/lib/auth";
import { errorMessage } from "@/lib/error-message";
import {
  factualContentHash,
  myTakeContentHash,
  parseDailyBriefDraft,
} from "@/lib/daily-brief";
import { getPostRow } from "@/lib/content/sync";
import { getCuratedAiAdminQueue } from "@/lib/curated-ai-queries";
import { getOpenReports } from "@/lib/explanation-queries";
import { getPendingDigests, getPendingItems, getRepurposeQueue, getSubmissions } from "@/lib/queries";
import { llmConfigured } from "@/lib/llm";
import { getNewsletterQueue } from "@/lib/newsletter-queries";
import { newsletterDeliveryConfigured } from "@/lib/resend";
import { reviewSchema } from "@/lib/review";
import { getAdminStories } from "@/lib/story-queries";
import { getSubscriberCounts, getSubscriberDeliveryQueue } from "@/lib/subscriber-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ story?: string | string[] }> };

export default async function AdminPage({ searchParams }: Props) {
  // proxy.ts asks for the password. Checked again here because this page lists subscribers.
  if (!authorizeAdmin({ headers: await headers() })) notFound();

  const { story } = await searchParams;
  const storySearch = typeof story === "string" ? story : "";
  const [
    pending,
    queue,
    subs,
    pendingDigests,
    curatedAi,
    newsletterQueue,
    subscriberDelivery,
    adminStories,
    openReports,
    subscriberCounts,
  ] = await Promise.all([
    getPendingItems(),
    getRepurposeQueue(),
    getSubmissions(),
    getPendingDigests(),
    getCuratedAiAdminQueue(),
    getNewsletterQueue(),
    getSubscriberDeliveryQueue(),
    getAdminStories(storySearch),
    getOpenReports(),
    getSubscriberCounts(),
  ]);

  const legacyDigests = pendingDigests.digests.filter((digest) => !digest.dailyDraft);
  const digestRows = await Promise.all(
    legacyDigests.map(async (digest) => ({
      digest,
      post: digest.blogPostSlug ? await getPostRow(digest.blogPostSlug) : null,
    })),
  );

  const dailyErrors: string[] = [];
  const dailyRecords = pendingDigests.digests.flatMap((digest) => {
    if (!digest.dailyDraft) return [];
    try {
      const draft = parseDailyBriefDraft(digest.dailyDraft);
      const review = reviewSchema.safeParse(digest.reviewReport);
      return [
        {
          key: `${digest.id}:${digest.updatedAt.toISOString()}`,
          record: {
            id: digest.id,
            date: digest.date,
            status: digest.status,
            draftVersion: digest.draftVersion,
            draft,
            reviewReport: review.success ? review.data : null,
            reviewCurrent: digest.reviewedContentHash === factualContentHash(draft),
            myTakeConfirmed:
              Boolean(digest.myTakeConfirmedAt && digest.myTakeConfirmedBy) &&
              digest.myTakeConfirmedHash === myTakeContentHash(draft.myTake),
            reviewedAt: digest.reviewedAt?.toISOString() ?? null,
            myTakeConfirmedAt: digest.myTakeConfirmedAt?.toISOString() ?? null,
          },
        },
      ];
    } catch (error) {
      dailyErrors.push(
        `Digest #${digest.id} has an invalid structured draft: ${errorMessage(error)}`,
      );
      return [];
    }
  });

  const errors = [
    pending.error,
    queue.error,
    subs.error,
    pendingDigests.error,
    curatedAi.error,
    adminStories.error,
    openReports.error,
    ...dailyErrors,
  ].filter(Boolean);

  return (
    <div className="space-y-8 py-8">
      <header className="space-y-1.5">
        <p className="eyebrow">Internal</p>
        <h1 className="text-[24px] font-bold tracking-tight">Admin</h1>
        <p className="font-mono text-[12px] text-muted">
          distribution: manual LinkedIn/X/Instagram copy · llm: {llmConfigured() ? "configured" : "not configured"}
          {" · "}newsletter delivery: {newsletterDeliveryConfigured() ? "configured" : "not configured"}
        </p>
      </header>

      {errors.length > 0 && (
        <p role="alert" className="card p-4 font-mono text-[12.5px]">
          {errors[0]}
        </p>
      )}

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">
          Daily Brief editor{" "}
          <span className="font-mono text-[12px] font-normal text-muted">
            ({dailyRecords.length})
          </span>
        </h2>
        <p className="mt-1 text-[13px] text-muted">
          Edit the structured brief, inspect its evidence, review the factual revision, then add and confirm My Take.
        </p>
        <div className="mt-4 space-y-5">
          {dailyRecords.length > 0 ? (
            dailyRecords.map(({ key, record }) => <DailyDigestEditor key={key} record={record} />)
          ) : (
            <p className="text-[13.5px] text-muted">No structured Daily Briefs awaiting review.</p>
          )}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">
          Newsletter outbox{" "}
          <span className="font-mono text-[12px] font-normal text-muted">
            ({newsletterQueue.newsletters.length})
          </span>
        </h2>
        <p className="mt-1 max-w-3xl text-[13px] leading-5 text-muted">
          Prepare an email from a published structured Daily snapshot, review its exact preview,
          approve it, then send it as a separate action. Web publication never sends email.
        </p>
        <div className="mt-4">
          <NewsletterQueue
            newsletters={newsletterQueue.newsletters}
            error={newsletterQueue.error}
          />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">Newsletter signups</h2>
        <p className="mt-1 text-[13px] leading-5 text-muted">
          {subscriberCounts
            ? `${subscriberCounts.active} active, ${subscriberCounts.joinedThisWeek} joined in the last 7 days. Return visits are in Vercel Analytics as the page /-/returning.`
            : "The numbers could not load. Refresh the page to try again."}
        </p>
      </section>

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">
          Subscriber delivery repair{" "}
          <span className="font-mono text-[12px] font-normal text-muted">
            ({subscriberDelivery.total})
          </span>
        </h2>
        <p className="mt-1 max-w-3xl text-[13px] leading-5 text-muted">
          Retry only active captured addresses that never received a provider contact ID. This
          queue must be empty before a newsletter send can be claimed.
        </p>
        <div className="mt-4">
          <SubscriberDeliveryQueue
            subscribers={subscriberDelivery.subscribers}
            total={subscriberDelivery.total}
            error={subscriberDelivery.error}
          />
        </div>
      </section>

      {digestRows.length > 0 && (
        <section className="card p-5">
          <h2 className="text-[15px] font-semibold">
            Legacy digest recovery{" "}
            <span className="font-mono text-[12px] font-normal text-muted">
              ({digestRows.length})
            </span>
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Pre-structured drafts remain recoverable until their queue is empty.
          </p>
          <div className="mt-3">
            <DigestQueue rows={digestRows} />
          </div>
        </section>
      )}

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">
          Repurpose queue{" "}
          <span className="font-mono text-[12px] font-normal text-muted">
            ({queue.jobs.length})
          </span>
        </h2>
        <div className="mt-3">
          <RepurposeQueue jobs={queue.jobs} />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">
          Curated AI desk{" "}
          <span className="font-mono text-[12px] font-normal text-muted">
            ({curatedAi.items.length})
          </span>
        </h2>
        <p className="mt-1 text-[13px] text-muted">
          Review approved ingestion records into immutable public snapshots. Approval alone never publishes to the AI desk.
        </p>
        <div className="mt-4">
          <AiCurationQueue items={curatedAi.items} />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">AI explanations</h2>
        <p className="mb-3 mt-1 max-w-3xl text-[13px] leading-5 text-muted">
          Explanations publish automatically with an AI label. Turning them off removes them from every page and stops new ones.
        </p>
        {!openReports.error && <ExplanationControls enabled={openReports.enabled} reports={openReports.reports} />}
      </section>

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">Published stories</h2>
        <p className="mt-1 max-w-3xl text-[13px] leading-5 text-muted">
          Headlines publish automatically. Hide a story to take it off the site at once. This list shows
          hidden stories and the top of the feed; search to reach any other story.
        </p>
        <form action="/admin" className="mt-3 flex flex-wrap gap-2">
          <input
            type="search"
            name="story"
            defaultValue={storySearch}
            aria-label="Find a story by headline or link"
            placeholder="Headline or story link"
            className="field min-w-0 flex-1"
          />
          <button type="submit" className="btn btn-secondary">
            Find story
          </button>
        </form>
        <div className="mt-3">
          <StoryQueue
            stories={adminStories.stories}
            emptyMessage={storySearch ? "No story matches that search." : "No stories in the last 30 days."}
          />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">Papers and open-source projects</h2>
        <p className="mb-3 mt-1 max-w-3xl text-[13px] leading-5 text-muted">
          Both lists publish automatically. Paste an arXiv number, a paper link or a GitHub project to take it off the site at once.
        </p>
        <ListingControls />
      </section>

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">
          Ingested items awaiting approval{" "}
          <span className="font-mono text-[12px] font-normal text-muted">
            ({pending.items.length})
          </span>
        </h2>
        <div className="mt-3">
          <PendingItemsQueue items={pending.items} />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold">
          Community submissions{" "}
          <span className="font-mono text-[12px] font-normal text-muted">
            ({subs.submissions.length})
          </span>
        </h2>
        <div className="mt-3">
          <SubmissionsQueue submissions={subs.submissions} />
        </div>
      </section>
    </div>
  );
}
