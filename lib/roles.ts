import type { AUDIENCES } from "@/lib/explanations";
import type { StoryTopic } from "@/lib/story-topics";

type Audience = (typeof AUDIENCES)[number]["key"];

/** The kinds of reader who can have the news ordered and explained for them. */
export const ROLES = [
  {
    slug: "engineer",
    label: "Engineer",
    readers: "engineers",
    intro: "New models, tools and techniques, and what each one changes in the code you write.",
    /** Which explanations to show, most useful first. */
    audiences: ["engineers"],
    topics: ["models", "agents", "tools"],
    next: [
      { href: "/open-source?for=code", label: "Open-source coding tools", about: "Projects gaining stars, with the rules for how they are picked." },
      { href: "/papers?code=1", label: "Papers with code", about: "Research you can run today." },
      { href: "/models", label: "Compare models", about: "Price, limits and ratings side by side." },
    ],
  },
  {
    slug: "tech-lead",
    label: "Tech lead",
    readers: "tech leads",
    intro: "What to adopt, what to wait on, and the risks to raise with your team.",
    audiences: ["leaders", "engineers"],
    topics: ["tools", "security", "agents"],
    next: [
      { href: "/models", label: "Choose a model", about: "Filter by task, budget and whether you can host it." },
      { href: "/open-source?for=evaluate", label: "Tools for testing and monitoring", about: "Check AI features before and after release." },
      { href: "/daily", label: "Today's edition", about: "The day's main stories in a few minutes." },
    ],
  },
  {
    slug: "manager",
    label: "Manager",
    readers: "managers",
    intro: "Cost, hiring, risk and timing, without the jargon.",
    audiences: ["leaders"],
    topics: ["business", "policy", "security"],
    next: [
      { href: "/daily", label: "Today's edition", about: "The day's main stories in a few minutes." },
      { href: "/news?topic=business", label: "Business news", about: "Funding, deals, jobs and spending." },
      { href: "/news?topic=policy", label: "Policy and law", about: "Rules and court cases that may affect your plans." },
    ],
  },
  {
    slug: "curious",
    label: "Curious",
    readers: "curious people",
    intro: "What is happening in AI and why it matters, in plain words.",
    audiences: ["everyone"],
    topics: ["models", "research", "policy"],
    next: [
      { href: "/daily", label: "Today's edition", about: "The day's main stories in a few minutes." },
      { href: "/papers", label: "Popular research", about: "What scientists are talking about, explained simply." },
      { href: "/models", label: "AI models", about: "Who makes them and what they cost." },
    ],
  },
] as const satisfies readonly {
  slug: string;
  label: string;
  readers: string;
  intro: string;
  audiences: readonly Audience[];
  topics: readonly StoryTopic[];
  next: readonly { href: string; label: string; about: string }[];
}[];

export type Role = (typeof ROLES)[number];
export type RoleSlug = Role["slug"];

export const isRoleSlug = (value: unknown): value is RoleSlug => ROLES.some(({ slug }) => slug === value);
export const getRole = (slug: RoleSlug): Role => ROLES.find((role) => role.slug === slug)!;
