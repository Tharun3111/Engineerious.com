import { NextResponse } from "next/server";

import { getReaderFeed } from "@/lib/reader-feed-queries";

/** One file for every reader, so no request ever says who is reading or what they follow. */
export const dynamic = "force-static";
export const revalidate = 300;

export async function GET() {
  const { feed, error } = await getReaderFeed({ keepLastGood: true });
  return NextResponse.json(error ? { error: "Stories could not load." } : feed, { status: error ? 503 : 200 });
}
