/**
 * Site identity. The publication is the public face: Engineerious owns the header,
 * titles, share images, feeds and structured data. AUTHOR_NAME appears only on the
 * About page and on work that person signed (see bylineFor).
 */
export const SITE_NAME = "Engineerious";
export const SITE_TAGLINE = "AI, explained for the work you do";
export const SITE_DESCRIPTION =
  "Follow what is changing in AI, read the original sources, and see why it matters to you.";
export const AUTHOR_NAME = "Tharun Chowdary Malepati";

export type Byline = { type: "Person" | "Organization"; name: string };

/** Machine drafts carry the publication's name. Only human work carries a person's. */
export function bylineFor(origin: string): Byline {
  return origin === "ai_generated"
    ? { type: "Organization", name: SITE_NAME }
    : { type: "Person", name: AUTHOR_NAME };
}

export function organizationJsonLd(siteUrl: string) {
  const site = siteUrl.replace(/\/$/, "");
  return {
    "@type": "Organization" as const,
    "@id": `${site}/#organization`,
    name: SITE_NAME,
    url: site,
    logo: { "@type": "ImageObject" as const, url: `${site}/icon.svg` },
  };
}

/**
 * An address is safe to print site-wide only when its mailbox does not name the
 * author. Anything else is withheld, and callers link to About instead.
 */
export function publicContactEmail(email: string | undefined): string | null {
  const address = email?.trim();
  if (!address) return null;
  const mailbox = address.split("@")[0].toLowerCase();
  const namesAuthor = AUTHOR_NAME.toLowerCase()
    .split(" ")
    .some((part) => mailbox.includes(part));
  return namesAuthor ? null : address;
}

type ContactConfig = {
  contactEmail?: string;
  githubUrl?: string;
  linkedinUrl?: string;
  twitterUrl?: string;
  instagramUrl?: string;
  coffeeUrl?: string;
};

/** Configured public profiles, in display order. */
export function socialProfiles(config: ContactConfig): { label: string; href: string }[] {
  return [
    { label: "GitHub", href: config.githubUrl },
    { label: "LinkedIn", href: config.linkedinUrl },
    { label: "X", href: config.twitterUrl },
    { label: "Instagram", href: config.instagramUrl },
  ].flatMap(({ label, href }) => (href ? [{ label, href }] : []));
}

/** Where a site-wide "Contact" link goes, or null when About has nothing to offer. */
export function contactHref(config: ContactConfig): string | null {
  const email = publicContactEmail(config.contactEmail);
  if (email) return `mailto:${email}`;
  return config.contactEmail?.trim() || socialProfiles(config).length > 0 ? "/about#connect" : null;
}

/** The tabs at the foot of every page. Only what has been set up appears, so none leads nowhere. */
export function helloLinks(config: ContactConfig): { label: string; about: string; href: string }[] {
  const contact = contactHref(config);
  return [
    { label: "Buy me a coffee", about: "Help keep the site free", href: config.coffeeUrl },
    { label: "LinkedIn", about: "Connect with me", href: config.linkedinUrl && "/linkedin" },
    { label: "Email", about: "Say hello, or ask something", href: contact ?? undefined },
  ].flatMap(({ href, ...tab }) => (href ? [{ ...tab, href }] : []));
}

/** A page that sets its own openGraph loses the inherited image unless it repeats it. */
export const SHARE_IMAGE = "/opengraph-image";
