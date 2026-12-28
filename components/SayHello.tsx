import { env } from "@/lib/env";
import { helloLinks } from "@/lib/site";

/** Ways to help or get in touch. It appears once at least one link has been set up. */
export function SayHello() {
  const links = helloLinks(env);
  if (links.length === 0) return null;
  return (
    <section aria-labelledby="hello-title" className="card flex flex-col gap-5 p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <h2 id="hello-title" className="font-display text-[21px] leading-[1.2] sm:text-[24px]">Engineerious is free to read</h2>
        <p className="mt-1.5 text-[16px] leading-6 text-muted">Help keep it going, or just say hello.</p>
      </div>
      <ul className="flex flex-wrap gap-3">
        {links.map(({ label, about, href }) => (
          <li key={label}>
            <a href={href} title={about} className="btn btn-secondary">{label}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}
