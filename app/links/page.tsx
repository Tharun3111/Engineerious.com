import type { Metadata } from "next";
import Link from "next/link";

import { BrandMark } from "@/components/BrandMark";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Links",
  description: "Everything Engineerious, in one place.",
  alternates: { canonical: "/links" },
};

const LINKS: { label: string; href: string }[] = [
  { label: "Read the blog", href: "/blog" },
  { label: "Get the newsletter", href: "/subscribe" },
  { label: "About", href: "/about" },
];

export default function LinksPage() {
  return (
    <div className="mx-auto flex min-h-[80svh] max-w-sm flex-col items-center py-16 text-center">
      <h1 className="font-display text-[20px] font-semibold tracking-[-0.03em]">
        <Link href="/" className="inline-flex items-center gap-3">
          <BrandMark size="lg" />
          {SITE_NAME}
        </Link>
      </h1>
      <p className="mt-4 text-[15px] text-muted">{SITE_TAGLINE}.</p>

      <nav aria-label="Engineerious links" className="mt-8 flex w-full flex-col gap-3">
        {LINKS.map((link) => (
          <Link
            key={link.label}
            href={link.href}
            className="btn btn-secondary w-full justify-center py-3 text-[15px]"
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
