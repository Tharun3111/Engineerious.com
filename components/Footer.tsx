import Link from "next/link";

import { BrandMark } from "@/components/BrandMark";
import { SayHello } from "@/components/SayHello";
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
    <footer className="page mt-20 sm:mt-28">
      <SayHello />
      <div className="mt-14 grid gap-10 border-t-[1.5px] border-rule-strong py-10 md:grid-cols-[minmax(0,1.4fr)_1fr_1fr_1fr]">
        <div className="max-w-md">
          <Link href="/" aria-label="Engineerious home" className="inline-flex items-center gap-3">
            <BrandMark size="lg" />
            <span className="font-display text-[21px]">
              {SITE_NAME}
            </span>
          </Link>
          <p className="mt-4 max-w-[36ch] text-[16px] leading-7 text-muted">
            {SITE_DESCRIPTION}
          </p>
        </div>

        <nav aria-label="Explore Engineerious">
          <p className="text-[16px] font-semibold">Explore</p>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 md:grid-cols-1">
            {EXPLORE.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="inline-flex min-h-11 items-center text-[16px] hover:underline">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="AI news by role">
          <p className="text-[16px] font-semibold">AI news for</p>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 md:grid-cols-1">
            {ROLES.map(({ slug, readers }) => (
              <li key={slug}>
                <Link href={`/for/${slug}`} className="inline-flex min-h-11 items-center text-[16px] hover:underline">
                  {readers.charAt(0).toUpperCase() + readers.slice(1)}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/you" className="inline-flex min-h-11 items-center text-[16px] hover:underline">
                You
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Editorial policies">
          <p className="text-[16px] font-semibold">Standards</p>
          <ul className="mt-2">
            {LEGAL.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="inline-flex min-h-11 items-center text-[16px] hover:underline">
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/rss.xml" className="inline-flex min-h-11 items-center text-[16px] hover:underline">
                RSS feed
              </Link>
            </li>
            {contact && (
              <li>
                <a href={contact} className="inline-flex min-h-11 items-center text-[16px] hover:underline">
                  Contact
                </a>
              </li>
            )}
          </ul>
        </nav>
      </div>

      <div className="border-t border-rule-strong">
        <div className="flex flex-wrap items-center justify-between gap-2 py-5 text-[14px] text-muted">
          <span>© {new Date().getFullYear()} {SITE_NAME}</span>
          <ThemeSelect />
          <span>{SITE_TAGLINE}</span>
        </div>
      </div>
    </footer>
  );
}
