import type { ReactNode } from "react";

/** The top of every page: what it is, then the choices that change it. */
export function PageHead({ aside, foot, children }: {
  aside?: ReactNode;
  /** Filters and other choices. */
  foot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <header>
      <div className="page-head">
        <div>{children}</div>
        {aside}
      </div>
      {foot && <div className="head-foot">{foot}</div>}
    </header>
  );
}

/** How many things the page lists. An empty list has its own message. */
export function HeadCount({ value, label }: { value: number; label: string }) {
  if (value === 0) return null;
  return <p className="head-count"><strong>{value}</strong> {label}</p>;
}
