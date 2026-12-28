import Link from "next/link";

import { BrandMark } from "@/components/BrandMark";
import { SayHello } from "@/components/SayHello";
import { ThemeSelect } from "@/components/ThemeSelect";
import { env } from "@/lib/env";
import { ROLES } from "@/lib/roles";
import { contactHref, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

type FooterLink = { href: string; label: string };

const NEWS: FooterLink[] = [
  { href: "/news", label: "News" },
  { href: "/daily", label: "Daily brief" },
  { href: "/calendar", label: "Calendar" },
];
const LOOK_UP: FooterLink[] = [
  { href: "/models", label: "Models" },
  { href: "/papers", label: "Papers" },
  { href: "/open-source", label: "Open source" },
];
const FOR_YOU: FooterLink[] = [
  ...ROLES.map(({ slug, readers }) => ({ href: `/for/${slug}`, label: `AI news for ${readers}` })),
  { href: "/you", label: "Your role and topics" },
];
const ABOUT: FooterLink[] = [
  { href: "/about", label: "About" },
  { href: "/editorial-standards", label: "Editorial standards" },
  { href: "/corrections", label: "Corrections" },
  { href: "/ethics", label: "Ethics" },
  { href: "/privacy", label: "Privacy" },
  { href: "/subscribe", label: "Newsletter" },
  { href: "/rss.xml", label: "RSS feed" },
];

function FooterColumn({ title, links }: { title: string; links: readonly FooterLink[] }) {
  return (
    <nav aria-label={title}>
      <p className="text-[14px] font-semibold">{title}</p>
      <ul className="mt-1">
        {links.map(({ href, label }) => (
          <li key={href}><Link href={href} className="inline-flex min-h-11 items-center text-[16px] text-muted hover:text-fg hover:underline">{label}</Link></li>
        ))}
      </ul>
    </nav>
  );
}

/** Writing is listed once something is published. */
export function Footer({ writing = false }: { writing?: boolean }) {
  const contact = contactHref(env);

  return (
    <footer className="mt-20 border-t border-rule sm:mt-28">
      <div className="page pt-12">
        <SayHello />
        <div className="grid gap-x-10 gap-y-8 py-12 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]">
          <div className="sm:col-span-2 lg:col-span-1">
            <Link href="/" aria-label="Engineerious home" className="inline-flex min-h-11 items-center gap-3">
              <BrandMark size="lg" />
              <span className="font-display text-[21px]">{SITE_NAME}</span>
            </Link>
            <p className="mt-3 max-w-[36ch] text-[16px] leading-7 text-muted">{SITE_DESCRIPTION}</p>
          </div>
          <FooterColumn title="Keep up" links={writing ? [...NEWS, { href: "/blog", label: "Writing" }] : NEWS} />
          <FooterColumn title="Look up" links={LOOK_UP} />
          <FooterColumn title="For your work" links={FOR_YOU} />
          <FooterColumn title="Engineerious" links={contact ? [...ABOUT, { href: contact, label: "Contact" }] : ABOUT} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule py-5 text-[14px] text-muted">
          <span>© {new Date().getFullYear()} {SITE_NAME}</span>
          <ThemeSelect />
          <span>{SITE_TAGLINE}</span>
        </div>
      </div>
    </footer>
  );
}
