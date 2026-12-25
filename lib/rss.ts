export type RssEntry = {
  title: string;
  link: string;
  description: string;
  date: Date;
  category: string;
};

export type RssChannel = { title: string; description: string; /** Page and feed, as paths on this site. */ page: string; self: string };

const MAIN: RssChannel = {
  title: "Engineerious",
  description: "The day in AI, explained, plus engineering field notes from Engineerious. Automatic editions are labelled.",
  page: "",
  self: "/rss.xml",
};

export function escapeXml(value: string): string {
  return value
    // XML 1.0 forbids these outright, and one is enough to break a whole feed.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Newest first. An entry without a real date is left out. */
export function buildRssXml(site: string, sourceEntries: readonly RssEntry[], channel: RssChannel = MAIN): string {
  const entries = sourceEntries
    .filter((entry) => !Number.isNaN(entry.date.getTime()))
    .toSorted((a, b) => b.date.getTime() - a.date.getTime());
  const lastBuildDate = entries[0]?.date.toUTCString();

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(channel.title)}</title>
    <link>${escapeXml(`${site}${channel.page}`)}</link>
    <description>${escapeXml(channel.description)}</description>
    <language>en-US</language>${lastBuildDate ? `
    <lastBuildDate>${lastBuildDate}</lastBuildDate>` : ""}
    <atom:link href="${escapeXml(`${site}${channel.self}`)}" rel="self" type="application/rss+xml" />
${entries
  .map(
    (entry) => `    <item>
      <title>${escapeXml(entry.title)}</title>
      <link>${escapeXml(entry.link)}</link>
      <guid isPermaLink="true">${escapeXml(entry.link)}</guid>
      <category>${escapeXml(entry.category)}</category>
      <description>${escapeXml(entry.description)}</description>
      <pubDate>${entry.date.toUTCString()}</pubDate>
    </item>`,
  )
  .join("\n")}
  </channel>
</rss>`;
}

export const rssResponse = (xml: string) =>
  new Response(xml, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=0, s-maxage=900, stale-while-revalidate=3600",
    },
  });
