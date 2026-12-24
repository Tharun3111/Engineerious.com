/** The Proof Loop mark. Strokes follow the theme so it stays visible in dark mode. */
export function BrandMark({ size = "sm" }: { size?: "sm" | "lg" }) {
  const px = size === "lg" ? 44 : 30;

  return (
    <svg viewBox="0 0 64 64" width={px} height={px} aria-hidden="true" className="shrink-0">
      <path
        d="M35.65 11.2A21.12 21.12 0 1 0 52.8 28.35"
        fill="none"
        stroke="var(--fg)"
        strokeWidth="7"
      />
      <path fill="var(--accent)" d="M42.9 12.9H51v8.1h-8.1z" />
    </svg>
  );
}
