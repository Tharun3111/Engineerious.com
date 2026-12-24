type Relatable = {
  slug: string;
  pillar: string;
  tags: string[];
  featured: boolean;
  date: Date;
};

/**
 * "Read next" after a post: same pillar first, then shared tags, editorial picks
 * break ties, newest after that. Fills with the newest remaining posts so a
 * reader always has somewhere to go once there is more than one entry.
 */
export function relatedPosts<T extends Relatable>(current: Relatable, all: T[], limit = 3): T[] {
  const tags = new Set(current.tags);
  const score = (post: T) =>
    (post.pillar === current.pillar ? 4 : 0) +
    post.tags.filter((tag) => tags.has(tag)).length * 2 +
    (post.featured ? 1 : 0);

  return all
    .filter((post) => post.slug !== current.slug)
    .map((post) => ({ post, score: score(post) }))
    .sort((a, b) => b.score - a.score || b.post.date.getTime() - a.post.date.getTime())
    .slice(0, limit)
    .map(({ post }) => post);
}

/** Editorial picks, newest first. */
export function featuredPosts<T extends Relatable>(all: T[], limit = 6): T[] {
  return all
    .filter((post) => post.featured)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, limit);
}
