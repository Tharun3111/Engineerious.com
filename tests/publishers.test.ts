import { describe, expect, it } from "vitest";

import { isTrustedPage, PUBLISHER_HOSTS } from "@/lib/publishers";
import { RSS_SOURCES } from "@/lib/sources";

describe("pages a Daily Brief may rest on", () => {
  it.each([
    "https://openai.com/index/voyager",
    "https://www.cnbc.com/2027/01/01/new-york-raise-act.html",
    "https://aws.amazon.com/blogs/machine-learning/agents",
    "https://huggingface.co/blog/release",
    "https://www.microsoft.com/en-us/research/blog/x",
    "https://arxiv.org/abs/2612.00001?context=cs",
  ])("accepts %s", (url) => expect(isTrustedPage(url)).toBe(true));

  // Every one of these came back from a real search, or is one letter from one that did.
  it.each([
    ["a copy of a news site", "https://6ac3--8news.netlify.app/en/story"],
    ["a lookalike host", "https://openai.com.example.net/index/x"],
    ["a forum on a lab's own domain", "https://community.openai.com/t/idea/1"],
    ["a marketplace listing", "https://marketplace.microsoft.com/en-us/product/x"],
    ["a shop page beside a blog", "https://aws.amazon.com/marketplace/pp/prodview-x"],
    ["a member's upload", "https://huggingface.co/someone/model"],
    ["a member's post", "https://huggingface.co/blog/someone/post"],
    ["an address with a name in front of the host", "https://someone@openai.com/index/x"],
    ["a front page", "https://techcrunch.com/"],
    ["a list of posts", "https://www.marktechpost.com/category/editors-pick/staff"],
    ["a topic list", "https://www.theregister.com/tag/nvidia"],
    ["an unencrypted page", "http://openai.com/index/x"],
    ["something that is not an address", "openai.com"],
    ["a word every object knows", "https://constructor/x"],
  ])("refuses %s", (_name, url) => expect(isTrustedPage(url)).toBe(false));

  it("covers every feed the site already follows, within the search limit", () => {
    const hosts = RSS_SOURCES.map(({ url }) => new URL(url).hostname.replace(/^(?:www|rss)\./, ""));
    expect(hosts.filter((host) => !PUBLISHER_HOSTS.includes(host))).toEqual([]);
    expect(PUBLISHER_HOSTS.length).toBeLessThanOrEqual(300);
  });
});
