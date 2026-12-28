import type { Metadata, Viewport } from "next";

import "@fontsource-variable/instrument-sans/wght.css";

import { Footer } from "@/components/Footer";
import { JsonLd } from "@/components/JsonLd";
import { Nav } from "@/components/Nav";
import { PrivacyAnalytics } from "@/components/PrivacyAnalytics";
import { getPublishedWritingPosts } from "@/lib/content/blog";
import { env } from "@/lib/env";
import { organizationJsonLd, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const SITE_TITLE = `${SITE_NAME}: AI news, model comparisons and research`;

export const metadata: Metadata = {
  metadataBase: new URL(env.siteUrl),
  applicationName: SITE_NAME,
  title: {
    default: SITE_TITLE,
    template: "%s · Engineerious",
  },
  description: SITE_DESCRIPTION,
  authors: [{ name: SITE_NAME, url: "/about" }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "technology",
  alternates: {
    types: { "application/rss+xml": "/rss.xml" },
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: ["/icon.svg"],
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: env.siteUrl,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  // Undefined fields render no tag at all — see lib/env.ts. Google Search Console
  // and Bing Webmaster Tools each hand you a token during "add property"; paste it
  // as GOOGLE_SITE_VERIFICATION / BING_SITE_VERIFICATION in Vercel and redeploy
  // (these bake into the static homepage at build time, so an env-var-only change
  // needs a redeploy to take effect).
  verification: {
    google: env.googleSiteVerification,
    other: env.bingSiteVerification ? { "msvalidate.01": env.bingSiteVerification } : undefined,
  },
  robots: { index: true, follow: true },
};

/** The colour of the header, so a phone's own bar carries on from it in both themes. */
export const viewport: Viewport = { themeColor: "#111827" };

const site = env.siteUrl.replace(/\/$/, "");
const organization = organizationJsonLd(site);

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${site}/#website`,
  name: SITE_NAME,
  url: site,
  description: SITE_DESCRIPTION,
  publisher: { "@id": organization["@id"] },
  inLanguage: "en-US",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const writing = (await getPublishedWritingPosts()).length > 0;
  return (
    // suppressHydrationWarning: the head script may set data-theme before React
    // hydrates (docs: guides/preventing-flash-before-hydration, "Themes").
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <JsonLd data={{ "@context": "https://schema.org", ...organization }} />
        <JsonLd data={websiteJsonLd} />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded-[5px] focus:bg-accent focus:px-3 focus:py-1.5 focus:text-accent-fg"
        >
          Skip to content
        </a>
        <Nav writing={writing} />
        <main id="main" className="page">
          {children}
        </main>
        <Footer writing={writing} />
        {process.env.VERCEL === "1" ? <PrivacyAnalytics /> : null}
      </body>
    </html>
  );
}
