"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { BrandMark } from "@/components/BrandMark";
import { CommandPalette } from "@/components/CommandPalette";
import { SITE_NAME } from "@/lib/site";
import { chooseTheme, oppositeTheme } from "@/lib/theme";

const LINKS = [
  { href: "/news", label: "News" },
  { href: "/daily", label: "Daily brief" },
  { href: "/calendar", label: "Calendar" },
  { href: "/models", label: "Models" },
  { href: "/papers", label: "Papers" },
  { href: "/open-source", label: "Open source" },
  { href: "/you", label: "For you" },
] as const;

const WRITING = { href: "/blog", label: "Writing" };

/** "/blog" is current on /blog/some-post too, but "/" must not match everything. */
function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Writing joins the menu once something is published. */
export function Nav({ writing = false }: { writing?: boolean }) {
  const links = writing ? [...LINKS, WRITING] : LINKS;
  const pathname = usePathname() ?? "";
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  const linkClass = (href: string, mobile = false) => {
    const current = isCurrent(pathname, href);
    return {
      current,
      className: mobile ? "nav-link w-full" : "nav-link",
    };
  };

  return (
    <header className="bind">
      <nav aria-label="Primary" className="page">
        <div className="flex min-h-16 items-center gap-2 lg:gap-4">
          <Link
            href="/"
            className="flex min-h-11 min-w-0 shrink items-center gap-2.5"
            aria-label="Engineerious home"
            onClick={() => setMenuOpen(false)}
          >
            <BrandMark />
            <span className="font-display whitespace-nowrap text-[18px]">
              {SITE_NAME}
            </span>
          </Link>

          <ul className="ml-3 hidden items-center gap-x-4 lg:flex xl:ml-8 xl:gap-x-7">
            {links.map((link) => {
              const { current, className } = linkClass(link.href);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={current ? "page" : undefined}
                    className={className}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* One panel for every width: two would both answer the keyboard shortcut. */}
          <div className="ml-auto flex shrink-0 items-center gap-1 lg:gap-2">
            <CommandPalette />
            <button type="button" aria-label="Switch between light and dark" onClick={() => chooseTheme(oppositeTheme())} className="nav-tool inline-flex h-11 w-11 items-center justify-center">
              <ThemeIcon />
            </button>
            <Link href="/subscribe" className="btn btn-sm !hidden shrink-0 btn-light xl:!inline-flex">
              Subscribe
            </Link>
            <button
              type="button"
              className="inline-flex lg:hidden h-11 w-11 items-center justify-center nav-tool"
              aria-expanded={menuOpen}
              aria-controls="mobile-primary-menu"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div id="mobile-primary-menu" className="border-t border-white/25 pb-4 pt-2 lg:hidden">
            <ul className="grid grid-cols-2 gap-x-6">
              {links.map((link) => {
                const { current, className } = linkClass(link.href, true);
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      aria-current={current ? "page" : undefined}
                      className={className}
                      onClick={() => setMenuOpen(false)}
                    >
                      {link.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Link
              href="/subscribe"
              className="btn mt-4 w-full btn-light sm:w-auto"
              onClick={() => setMenuOpen(false)}
            >
              Subscribe
            </Link>
          </div>
        )}
      </nav>
    </header>
  );
}

function ThemeIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M3 5.5h14M3 10h14M3 14.5h14" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="m5 5 10 10M15 5 5 15" strokeLinecap="round" />
    </svg>
  );
}
