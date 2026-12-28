import { isStoryTopic, type StoryTopic } from "@/lib/story-topics";

/** More outlines than this would leave no figure to read. */
const MOST = 3;

/** The topics of a day or a story, the main one first, for the outline of its date. */
export const topicsOf = (stories: readonly { topics: readonly string[] }[]): StoryTopic[] =>
  [...new Set(stories.flatMap(({ topics }) => topics.filter(isStoryTopic)))].slice(0, MOST);

/** The colour of a single story's dot. Not every story is about a topic we follow. */
export const mainTopic = (topics: readonly string[]): StoryTopic | "plain" => topics.find(isStoryTopic) ?? "plain";
