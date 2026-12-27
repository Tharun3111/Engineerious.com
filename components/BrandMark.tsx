/** A sheet of the pad with an E cut through it, in the same line as the date numbers. */
export function BrandMark({ size = "sm" }: { size?: "sm" | "lg" }) {
  const px = size === "lg" ? 48 : 34;

  return (
    <svg viewBox="0 0 64 64" width={px} height={px} aria-hidden="true" className="shrink-0">
      <path fill="#ffd036" d="M0 5a5 5 0 0 1 5-5h54a5 5 0 0 1 5 5v54a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5z" />
      <path fill="none" stroke="#ffffff" strokeWidth="18" strokeLinecap="square" d="M47 18H20v30h27M20 33h22" />
      <path fill="none" stroke="#17163b" strokeWidth="10" strokeLinecap="square" d="M47 18H20v30h27M20 33h22" />
    </svg>
  );
}
