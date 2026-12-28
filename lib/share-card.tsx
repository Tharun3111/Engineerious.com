import { ImageResponse } from "next/og";

import type { Paper } from "@/lib/day-paper";
import { SITE_NAME } from "@/lib/site";

export const SHARE_CARD_SIZE = { width: 1200, height: 630 };

/** The papers in `app/globals.css`. A picture cannot read the stylesheet, so a test compares the two. */
export const PAPER_COLOURS: Record<Paper, string> = {
  models: "#8fb4ff", agents: "#ffa3c7", tools: "#5fd6b0", research: "#ffa25f", business: "#b9db62",
  policy: "#ff8a7e", security: "#ffd036", hardware: "#cdb2ff", plain: "#ffffff", step: "#c3c9d8",
};
export const CARD_INK = "#17163b";
const HOLES = 40;
const LONG = 72;
const MAX_TITLE = 170;

type ShareCard = { badge: string; kicker: string; title: string; foot: string; paper?: Paper };

/** The picture shown when a page is shared: one sheet hanging from the pad, in its topic's paper. */
export function shareCard({ badge, kicker, title, foot, paper = "security" }: ShareCard): ImageResponse {
  const shown = title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE).replace(/\s+\S*$/, "")}…` : title;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: PAPER_COLOURS[paper], color: CARD_INK }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 112, padding: "0 64px", background: CARD_INK, color: "#ffffff" }}>
          <div style={{ display: "flex", fontSize: 32, fontWeight: 700 }}>{SITE_NAME}</div>
          <div style={{ display: "flex", fontSize: 26 }}>{badge}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "0 9px", marginTop: -6 }}>
          {Array.from({ length: HOLES }, (_, index) => (
            <div key={index} style={{ width: 12, height: 12, borderRadius: 6, background: CARD_INK }} />
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "space-between", padding: "44px 64px 52px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 28 }}>{kicker}</div>
            <div style={{ display: "flex", marginTop: 20, fontSize: shown.length > LONG ? 54 : 76, fontWeight: 700, lineHeight: 1.08, letterSpacing: "-0.035em" }}>
              {shown}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 24 }}>
            <div style={{ display: "flex" }}>{foot}</div>
            <div style={{ display: "flex", fontWeight: 700 }}>engineerious.com</div>
          </div>
        </div>
      </div>
    ),
    // The default is a year, which would outlast a page that is corrected or taken down.
    { ...SHARE_CARD_SIZE, headers: { "cache-control": "public, max-age=0, s-maxage=3600" } },
  );
}
