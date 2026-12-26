import Link from "next/link";

import { BrandMark } from "@/components/BrandMark";
import { ThemeSelect } from "@/components/ThemeSelect";
import { env } from "@/lib/env";
import { ROLES } from "@/lib/roles";
import { contactHref, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

const EXPLORE = [
  { href: "/news", label: "News" },
  { href: "/calendar", label: "Calendar" },
  { href: "/daily", label: "Daily" },
  { href: "/models", label: "Models" },
  { href: "/papers", label: "Papers" },
  { href: "/open-source", label: "Open source" },
  { href: "/blog", label: "Writing" },
  { href: "/ai", label: "AI desk" },
  { href: "/about", label: "About" },
] as const;

const LEGAL = [
  { href: "/privacy", label: "Privacy" },
  { href: "/editorial-standards", label: "Editorial standards" },
  { href: "/corrections", label: "Corrections" },
  { href: "/ethics", label: "Ethics" },
] as const;

export function Footer() {
  const contact = contactHref(env);

  return (
    <footer className="mt-20 border-t border-fg bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_1fr_1fr_1fr] lg:px-8">
        <div className="max-w-md">
          <Link href="/" aria-label="Engineerious home" className="inline-flex items-center gap-3">
            <BrandMark size="lg" />
            <span className="font-display text-[15px] font-semibold tracking-[-0.03em] text-fg">
              {SITE_NAME}
            </span>
          </Link>
          <p className="mt-4 text-[14.5px] leading-6 text-muted">
            {SITE_DESCRIPTION}
          </p>
        </div>

        <nav aria-label="Explore Engineerious">
          <p className="section-label">Explore</p>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 md:grid-cols-1">
            {EXPLORE.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="inline-flex min-h-11 items-center text-[13.5px] text-muted hover:text-accent">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="AI news by role">
          <p className="section-label">AI news for</p>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 md:grid-cols-1">
            {ROLES.map(({ slug, readers }) => (
              <li key={slug}>
                <Link href={`/for/${slug}`} className="inline-flex min-h-11 items-center text-[13.5px] text-muted hover:text-accent">
                  {readers.charAt(0).toUpperCase() + readers.slice(1)}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/you" className="inline-flex min-h-11 items-center text-[13.5px] text-muted hover:text-accent">
                You
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Editorial policies">
          <p className="section-label">Standards</p>
          <ul className="mt-2">
            {LEGAL.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="inline-flex min-h-11 items-center text-[13.5px] text-muted hover:text-accent">
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/rss.xml" className="inline-flex min-h-11 items-center text-[13.5px] text-muted hover:text-accent">
                RSS feed
              </Link>
            </li>
            {contact && (
              <li>
                <a href={contact} className="inline-flex min-h-11 items-center text-[13.5px] text-muted hover:text-accent">
                  Contact
                </a>
              </li>
            )}
          </ul>
        </nav>
      </div>

      <div className="border-t border-rule">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-[13px] text-muted sm:px-6 lg:px-8">
          <span>© {new Date().getFullYear()} {SITE_NAME}</span>
          <ThemeSelect />
          <span>{SITE_TAGLINE}</span>
        </div>
      </div>
    </footer>
  );
}
