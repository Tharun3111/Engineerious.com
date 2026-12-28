import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/BrandMark";
import { SayHello } from "@/components/SayHello";
import { ThemeSelect } from "@/components/ThemeSelect";
import { env } from "@/lib/env";
import { ROLES } from "@/lib/roles";
import { contactHref, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

/** What each page is for. A page has its topic's colour, every topic's, or none. */
const EXPLORE = [
  { href: "/news", label: "News", about: "Every story once, with all its sources", topic: "all" },
  { href: "/calendar", label: "Calendar", about: "The one story to know from each day", topic: "all" },
  { href: "/daily", label: "Daily", about: "Today's top stories in a few minutes", topic: "all" },
  { href: "/models", label: "Models", about: "Ratings and real prices, side by side", topic: "models" },
  { href: "/papers", label: "Papers", about: "The research people are voting for", topic: "research" },
  { href: "/open-source", label: "Open source", about: "Projects rising fast for their size", topic: "tools" },
  { href: "/blog", label: "Writing", about: "Longer pieces on using AI well" },
  { href: "/about", label: "About", about: "Who makes this, and why" },
] as const;

const LEGAL = [
  { href: "/privacy", label: "Privacy" },
  { href: "/editorial-standards", label: "Editorial standards" },
  { href: "/corrections", label: "Corrections" },
  { href: "/ethics", label: "Ethics" },
] as const;

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return <li><Link href={href} className="inline-flex min-h-11 items-center text-[16px] hover:underline">{children}</Link></li>;
}

function FooterRow({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <nav aria-label={label} className="sm:grid sm:grid-cols-[8rem_minmax(0,1fr)]">
      <p className="flex min-h-11 items-center text-[16px] font-semibold">{title}</p>
      <ul className="flex flex-wrap gap-x-6">{children}</ul>
    </nav>
  );
}

export function Footer() {
  const contact = contactHref(env);

  return (
    <footer className="page mt-20 sm:mt-28">
      <SayHello />
      <nav aria-labelledby="explore-title" className="mt-16">
        <h2 id="explore-title" className="font-display text-[30px] leading-[1.05] sm:text-[36px]">Explore</h2>
        <ul className="explore mt-5">
          {EXPLORE.map(({ href, label, about, ...page }) => (
            <li key={href} data-topic={"topic" in page ? page.topic : undefined}>
              <Link href={href}>
                <span className="font-display block text-[21px] leading-tight sm:text-[24px]">{label}</span>
                <span className="mt-1.5 block text-[14px] leading-5 text-muted sm:text-[16px] sm:leading-6">{about}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-14 grid gap-x-16 gap-y-8 border-t border-rule-strong py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div>
          <Link href="/" aria-label="Engineerious home" className="inline-flex items-center gap-3">
            <BrandMark size="lg" />
            <span className="font-display text-[21px]">{SITE_NAME}</span>
          </Link>
          <p className="mt-4 max-w-[36ch] text-[16px] leading-7 text-muted">{SITE_DESCRIPTION}</p>
        </div>
        <div className="space-y-5">
          <FooterRow label="AI news by role" title="AI news for">
            {ROLES.map(({ slug, readers }) => (
              <FooterLink key={slug} href={`/for/${slug}`}>{readers.charAt(0).toUpperCase() + readers.slice(1)}</FooterLink>
            ))}
            <FooterLink href="/you">You</FooterLink>
          </FooterRow>
          <FooterRow label="Editorial policies" title="Standards">
            {LEGAL.map(({ href, label }) => <FooterLink key={href} href={href}>{label}</FooterLink>)}
            <FooterLink href="/rss.xml">RSS feed</FooterLink>
            {contact && <FooterLink href={contact}>Contact</FooterLink>}
          </FooterRow>
        </div>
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
