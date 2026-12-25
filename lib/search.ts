import type { SearchItem } from "@/lib/search-index";

/** More than anyone scrolls through, and few enough to draw at once on a phone. */
export const MAX_RESULTS = 50;

const fold = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("en-US");
const startsWord = (text: string, term: string) => ` ${text.replace(/[^\p{L}\p{N}]+/gu, " ")}`.includes(` ${term}`);

/** 0 means no match. A word in the title beats one elsewhere, and the start of a word beats the middle. */
function scoreTerm(term: string, title: string, rest: string): number {
  if (startsWord(title, term)) return 4;
  if (title.includes(term)) return 3;
  if (startsWord(rest, term)) return 2;
  return rest.includes(term) ? 1 : 0;
}

/** Items that contain every word typed, best first. Equal matches keep the index's own order. */
export function searchItems(items: readonly SearchItem[], query: string): SearchItem[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...items];
  return items
    .map((item) => {
      const title = fold(item.title);
      const rest = fold([item.description, item.label, ...item.keywords].join(" "));
      const scores = terms.map((term) => scoreTerm(term, title, rest));
      return { item, score: scores.includes(0) ? 0 : scores.reduce((sum, score) => sum + score, 0) };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}
