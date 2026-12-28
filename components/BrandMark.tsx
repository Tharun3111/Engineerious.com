/** An E on a square, drawn to match `app/icon.svg`. */
export function BrandMark({ size = "sm" }: { size?: "sm" | "lg" }) {
  const px = size === "lg" ? 44 : 32;

  return (
    <svg viewBox="0 0 64 64" width={px} height={px} aria-hidden="true" className="shrink-0">
      <rect width="64" height="64" rx="14" fill="#4f46e5" />
      <path fill="none" stroke="#ffffff" strokeWidth="8" strokeLinecap="square" d="M45 18H22v28h23M22 32h18" />
    </svg>
  );
}
