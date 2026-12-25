import type { PaperSummary } from "@/db/schema";
import type { SourcePaper } from "@/lib/paper-source";
import type { PaperView } from "@/lib/papers";
import type { RepoCandidate, RepoView } from "@/lib/repos";

export const ABSTRACT =
  "Robots struggle to fold cloth because it changes shape. We introduce FoldNet, a policy trained on 1,200 demonstrations. In tests on 40 garments it succeeds 71.5% of the time, against 32% for the best baseline. It fails on thick wool.";

export function makeSummary(overrides: Partial<PaperSummary> = {}): PaperSummary {
  return {
    inShort: "A new method teaches robots to fold clothes by watching many examples.",
    problem: "Cloth is hard for robots to handle because its shape keeps changing.",
    approach: "The authors trained one controller on 1,200 recorded examples of folding.",
    found: "The authors report that it worked 71.5% of the time on 40 garments.",
    meaning: "Laundry and warehouse robots could handle soft items more reliably.",
    caution: "It still fails on thick wool, and 40 garments is a small test.",
    terms: [{ term: "policy", meaning: "The rules a robot follows to choose its next move." }],
    ...overrides,
  };
}

export function makeSourcePaper(id = "2612.00001", overrides: Partial<SourcePaper> = {}): SourcePaper {
  return {
    id, title: `FoldNet ${id}: robots that fold cloth`, abstract: ABSTRACT, authors: ["Ada One", "Ben Two"],
    publishedAt: new Date("2026-12-20T00:00:00Z"), listedOn: "2026-12-24", votes: 12, repoUrl: null, ...overrides,
  };
}

export function makePaper(id = "2612.00001", overrides: Partial<PaperView> = {}): PaperView {
  return { ...makeSourcePaper(id), publishedAt: "2026-12-20T00:00:00.000Z", summary: null, ...overrides };
}

export function makeCandidate(id = 1, overrides: Partial<RepoCandidate> = {}): RepoCandidate {
  const name = overrides.name ?? `acme/project-${id}`;
  return {
    id, name, url: `https://github.com/${name}`, description: "Build AI agents that finish long tasks.",
    topics: ["agents"], language: "Python", license: "MIT", stars: 2_000,
    createdAt: new Date("2026-06-01T00:00:00Z"), pushedAt: new Date("2026-12-23T00:00:00Z"), ...overrides,
  };
}

export function makeRepo(id = 1, overrides: Partial<RepoView> = {}): RepoView {
  const { name, url, language, stars } = makeCandidate(id);
  return {
    id, name, url, description: "Build AI agents that finish long tasks.", category: "agents", language, license: "MIT", stars,
    starHistory: [{ date: "2026-12-24", stars }], createdAt: "2026-06-01T00:00:00.000Z", pushedAt: "2026-12-23T00:00:00.000Z", ...overrides,
  };
}
