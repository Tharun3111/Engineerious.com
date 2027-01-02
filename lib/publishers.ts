/**
 * Publishers a Daily Brief may rest on. Nobody reads an automatic brief before it goes
 * out, and "the claim is on the page it links to" proves nothing when the page is a copy
 * of a news site or a stranger's post. Anyone can write on a forum, a marketplace, or a
 * profile, so hosts match exactly and some are limited to their own blog.
 */
const PUBLISHERS = new Map<string, RegExp | null>(Object.entries({
  // First-party: labs, platforms and standards bodies.
  "openai.com": null,
  "anthropic.com": null,
  "deepmind.google": null,
  "blog.google": null,
  "research.google": null,
  "ai.meta.com": null,
  "engineering.fb.com": null,
  "mistral.ai": null,
  "x.ai": null,
  "machinelearning.apple.com": null,
  // Posts by members sit one level deeper, at /blog/<member>/<post>.
  "huggingface.co": /^\/blog\/[^/]+\/?$/,
  "blogs.nvidia.com": null,
  "nvidianews.nvidia.com": null,
  "developer.nvidia.com": /^\/blog\//,
  "blogs.microsoft.com": null,
  "devblogs.microsoft.com": null,
  "microsoft.com": /\/research\//,
  "aws.amazon.com": /^\/blogs\//,
  "github.blog": null,
  "pytorch.org": null,
  "modelcontextprotocol.io": null,
  "blog.modelcontextprotocol.io": null,
  "blog.langchain.com": null,
  "nist.gov": null,
  // Research.
  "arxiv.org": null,
  "nature.com": null,
  // Press and practitioners.
  "simonwillison.net": null,
  "technologyreview.com": null,
  "marktechpost.com": null,
  "techcrunch.com": null,
  "arstechnica.com": null,
  "venturebeat.com": null,
  "wired.com": null,
  "theverge.com": null,
  "reuters.com": null,
  "apnews.com": null,
  "bbc.com": null,
  "theguardian.com": null,
  "cnbc.com": null,
  "axios.com": null,
  "theregister.com": null,
  "bleepingcomputer.com": null,
  "404media.co": null,
  "the-decoder.com": null,
  "infoq.com": null,
  "spectrum.ieee.org": null,
  "zdnet.com": null,
}));

export const PUBLISHER_HOSTS = [...PUBLISHERS.keys()];

/** A front page or a list changes through the day, so it cannot back a claim. */
const LISTING = /^\/?$|\/(?:category|tag|tags|topic|topics|author)\//;

export function isTrustedPage(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, username, hostname, pathname } = new URL(address);
  const path = PUBLISHERS.get(hostname.replace(/^www\./, ""));
  return protocol === "https:" && username === "" && path !== undefined && (path?.test(pathname) ?? true) && !LISTING.test(pathname);
}
