import { env } from "@/lib/env";
import { helloLinks } from "@/lib/site";

/** A notice with tabs to tear off. It appears once at least one link has been set up. */
export function SayHello() {
  const links = helloLinks(env);
  if (links.length === 0) return null;
  return (
    <section aria-labelledby="hello-title" data-topic="security" className="paper overflow-clip rounded-t-[4px] [overflow-clip-margin:12px]">
      <div className="px-5 py-7 sm:px-9">
        <h2 id="hello-title" className="font-display text-[24px] leading-[1.1] sm:text-[36px]">Engineerious is free to read</h2>
        <p className="mt-2 text-[16px] sm:text-[18px]">Take a tab if you want to help, or just say hello.</p>
      </div>
      <ul className="tabs">
        {links.map(({ label, about, href }) => (
          <li key={label}>
            <a href={href}>
              {label}
              <span className="text-[14px] font-medium">{about}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
