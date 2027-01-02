import type { Metadata } from "next";
import Link from "next/link";

import { PageHead } from "@/components/PageHead";

export const metadata: Metadata = {
  title: "Editorial Standards",
  description:
    "How Engineerious sources and labels its work, what AI publishes automatically, and what waits for a person.",
  alternates: { canonical: "/editorial-standards" },
};

export default function EditorialStandardsPage() {
  return (
    <div>
      <PageHead>
        <h1 className="font-display">
          How this site decides what to publish and how to label it.
        </h1>
      </PageHead>

      <section className="prose py-10 sm:py-14">
        <h2>Who publishes here</h2>
        <p>
          Engineerious is a single-operator site. One <Link href="/about">editor</Link> runs
          it, with no separate editorial staff and no outside reviewer. Two kinds of work
          appear here. Articles and newsletters wait for that editor&rsquo;s approval. News
          stories, their explanations, and the daily edition or brief publish automatically, with
          no person checking them first.
        </p>

        <h2 id="ai-explanations">AI explanations and the daily edition</h2>
        <p>
          Software groups news reports about the same event into one story. An AI model then
          reads the headline and the short text each publisher puts in its public feed, and
          writes what happened, why it matters, and what it means for engineers, leaders, and
          everyone else. It does not read the full article. Every explanation is labelled
          AI-generated and names the reports it used.
        </p>
        <p>Before an explanation appears, a program discards it if:</p>
        <ul>
          <li>it contains a number or a quotation that is not in the reports it names;</li>
          <li>it copies a long passage from a report;</li>
          <li>it is written as if a person here wrote it, or claims to be checked.</li>
        </ul>
        <p>
          When the reports say too little, the story shows its headline and links only. These
          checks catch some mistakes, not all: an explanation can still misread a report or
          miss context. Open the sources before you rely on it. Each story has a
          &ldquo;Report a problem&rdquo; form, and the editor can take an explanation down at
          once or turn all of them off.
        </p>
        <p>
          Popular research papers get a plain-language summary the same way, with the same checks.
          The AI reads only the title and the abstract its authors wrote, not the full paper.
          Open-source projects are picked by fixed rules, listed on{" "}
          <Link href="/open-source">their page</Link>. No AI writes about them.
        </p>
        <p>
          The daily edition lists the top stories of the last day and a half, ranked by the
          formula below. On days when a <Link href="#daily-brief">Daily Brief</Link> is ready, the
          brief takes its place.
        </p>

        <h2>Every article carries a provenance label</h2>
        <p>
          Every post on this site declares, in machine-checked metadata, four things:
        </p>
        <ul>
          <li>
            <strong>Origin:</strong> human-written, AI-assisted, or AI-generated
            first draft. This is not optional or self-reported after the fact; the
            content schema rejects a post that omits it.
          </li>
          <li>
            <strong>Source status:</strong> whether claims trace to primary sources,
            secondary reporting, or a mix.
          </li>
          <li>
            <strong>Tested status:</strong> whether a described technical claim was
            never independently tested, tested once, or independently repeated.
          </li>
          <li>
            <strong>Authenticity status:</strong> <em>pending</em> or{" "}
            <em>verified</em>. A post cannot be marked verified without both a named
            human reviewer and a timestamp attached. The schema enforces this.
          </li>
        </ul>
        <p>
          You can see this provenance block at the top of every post. See, for
          example, any entry in the{" "}
          <Link href="/blog">blog</Link>.
        </p>

        <h2 id="daily-brief">The Daily Brief</h2>
        <p>
          Each morning, software gathers AI news and research from a fixed list of publishers: AI labs,
          research sites and established news outlets. An AI model picks out the findings and writes a short brief with links to every
          source. A second AI pass then looks for claims the findings do not support.
        </p>
        <p>
          <strong>The brief then publishes automatically, labelled AI-generated, with no person checking it first.</strong>{" "}
          Before that, a program leaves out any story the second pass flagged, and any story with a
          page from outside that list or with a number, quotation or long copied passage that fails the checks above against the pages it
          links to. If fewer than three stories are left, no brief is published and the daily edition
          stays. These checks can miss mistakes, so open the sources. The editor can take a brief down
          at once.
        </p>
        <p>
          Some briefs are marked &ldquo;Human approved&rdquo;. The editor read those, added a personal
          take and published them by hand. Articles and newsletters always need that approval, and
          software can never mark anything verified.
        </p>

        <h2>Ranking and sourcing</h2>
        <p>
          News is ranked with a variant of Hacker
          News&rsquo;s ranking formula, weighted by source authority so a primary
          announcement from a lab can outrank a rewrite of it before either has a
          single vote. Stories show headlines, a short credited excerpt or an AI explanation,
          and links to each original. Engineerious does not republish other outlets&rsquo;
          articles.
        </p>

        <h2>Disclosure of AI assistance</h2>
        <p>
          Where AI tools are used to draft or research a piece, that is disclosed in
          the post&rsquo;s provenance label, not buried in a footer. News explanations carry
          their label next to the text. Human-written
          analysis and AI-assisted or AI-generated drafts are never presented under
          the same label.
        </p>

        <p>
          Questions about how a specific claim was sourced or labeled: see the{" "}
          <Link href="/corrections">corrections policy</Link> for how to reach out.
        </p>
      </section>
    </div>
  );
}
