import { isStoryTopic, type StoryTopic } from "@/lib/story-topics";

/** The colours of paper on the pad. `hole` is where the cut goes all the way through. */
export type Paper = StoryTopic | "plain" | "step";
export type Cut = { paper: Paper; inside: Paper[] };

/** More steps than this would leave no hole to read the number by. */
const MAX_STEPS = 3;

/**
 * A day's sheet is its main story's topic. The steps inside its number are the other
 * topics of the day, then the blank sheet for tomorrow. Paper that is blank already gets
 * a grey step instead, so its number can still be seen.
 */
export function cutFor(stories: readonly { topics: readonly string[] }[]): Cut {
  const [first] = stories;
  const paper: Paper = first?.topics.find(isStoryTopic) ?? "plain";
  const others = [...new Set(stories.flatMap(({ topics }) => topics.filter(isStoryTopic)))].filter((topic) => topic !== paper).slice(0, MAX_STEPS);
  if (paper !== "plain") return { paper, inside: [...others, "plain"] };
  return { paper, inside: others.length > 0 ? others : ["step"] };
}
