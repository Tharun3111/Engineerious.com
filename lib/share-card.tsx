import { ImageResponse } from "next/og";

import { SITE_NAME } from "@/lib/site";

export const SHARE_CARD_SIZE = { width: 1200, height: 630 };

const LONG = 72;
const MAX_TITLE = 170;

/** The picture shown when a page is shared. `badge` says what kind of page it is. */
export function shareCard({ badge, kicker, title, foot }: { badge: string; kicker: string; title: string; foot: string }): ImageResponse {
  const shown = title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE).replace(/\s+\S*$/, "")}…` : title;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "68px 72px",
          background: "#2331dc", color: "#ffffff",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700 }}>{SITE_NAME}</div>
          <div style={{ display: "flex", padding: "10px 20px", borderRadius: 999, background: "#ffc93c", color: "#0d1238", fontSize: 20, fontWeight: 700 }}>
            {badge}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", color: "#d3d9ff", fontSize: 24 }}>{kicker}</div>
          <div style={{ display: "flex", marginTop: 22, maxWidth: 1050, fontSize: shown.length > LONG ? 48 : 64, fontWeight: 700, lineHeight: 1.12, letterSpacing: "-0.035em" }}>
            {shown}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: "#d3d9ff", fontSize: 22 }}>
          <div style={{ display: "flex" }}>{foot}</div>
          <div style={{ display: "flex", color: "#ffffff", fontWeight: 700 }}>engineerious.com</div>
        </div>
      </div>
    ),
    // The default is a year, which would outlast a page that is corrected or taken down.
    { ...SHARE_CARD_SIZE, headers: { "cache-control": "public, max-age=0, s-maxage=3600" } },
  );
}
