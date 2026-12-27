import type { RoleSlug } from "@/lib/roles";

/** Each role has its own punch. */
const SHAPES: Record<RoleSlug, string> = {
  engineer: "M12 1l9.5 5.5v11L12 23l-9.5-5.5v-11z",
  "tech-lead": "M12 1.5L23.5 22H.5z",
  manager: "M2 2h20v20H2z",
  curious: "M12 1a11 11 0 110 22 11 11 0 010-22z",
};

export function RoleShape({ role, className, onAnimationEnd }: { role: RoleSlug; className?: string; onAnimationEnd?: () => void }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" onAnimationEnd={onAnimationEnd}>
      <path d={SHAPES[role]} />
    </svg>
  );
}
