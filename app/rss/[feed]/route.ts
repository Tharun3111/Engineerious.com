import { env } from "@/lib/env";
import { FEEDS, FeedUnavailable } from "@/lib/feeds";
import { buildRssXml, rssResponse } from "@/lib/rss";

export const revalidate = 900;
/** Any other address gets a 404. */
export const dynamicParams = false;

export const generateStaticParams = () => FEEDS.map(({ slug }) => ({ feed: `${slug}.xml` }));

export async function GET(_request: Request, { params }: { params: Promise<{ feed: string }> }) {
  const { feed: file } = await params;
  const feed = FEEDS.find(({ slug }) => file === `${slug}.xml`);
  if (!feed) return new Response("Not found.", { status: 404 });
  const site = env.siteUrl.replace(/\/$/, "");
  try {
    return rssResponse(buildRssXml(site, await feed.load(site), feed));
  } catch (error) {
    if (!(error instanceof FeedUnavailable)) throw error;
    return new Response("This feed could not load. Try again later.", { status: 503, headers: { "retry-after": "900" } });
  }
}
