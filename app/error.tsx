"use client";

import { useEffect } from "react";

import { PageHead } from "@/components/PageHead";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[route-error]", error);
  }, [error]);

  return (
    <div role="alert">
      <PageHead>
        <h1 className="font-display">This page could not load</h1>
        <p className="mb-6 mt-4 max-w-[44ch] text-[18px] leading-7 text-muted">
          Try again now, or come back in a few minutes.
        </p>
        <button type="button" onClick={reset} className="btn btn-primary">
          Try again
        </button>
      </PageHead>
    </div>
  );
}
