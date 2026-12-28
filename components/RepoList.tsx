import { barShare, PodiumCard } from "@/components/Podium";
import { momentum, repoCategoryLabel, starGain, type RepoView } from "@/lib/repos";
import { longDate } from "@/lib/time";

const count = new Intl.NumberFormat("en-US");

function Stars({ repo }: { repo: RepoView }) {
  const gain = starGain(repo.starHistory);
  return (
    <p className="text-[14px] leading-6">
      <span className="font-semibold tabular-nums">{count.format(repo.stars)}</span> stars
      {!gain ? <> since {longDate(repo.createdAt.slice(0, 10))}</>
        : gain.stars === 0 ? <>, no change in {gain.days} days</>
        : <>, {gain.stars < 0 ? "−" : "+"}{count.format(Math.abs(gain.stars))} in {gain.days} days</>}
    </p>
  );
}

/** The project's own name is the link; who made it is printed under it. */
function Name({ repo, className }: { repo: RepoView; className: string }) {
  const [owner, project] = repo.name.split("/");
  return (
    <div className="min-w-0">
      <h3 className={`break-words ${className}`}>
        <a href={repo.url} target="_blank" rel="noopener noreferrer nofollow" className="after:absolute after:inset-0 after:content-['']">{project}</a>
      </h3>
      <p className="break-words text-[14px] leading-5 text-muted">by {owner}</p>
    </div>
  );
}

const madeWith = (repo: RepoView) => [repo.language, repo.license].filter(Boolean).join(", ");

/** The three rising fastest, with their place cut out, then the rest as an index. */
export function RepoList({ repos, podium, now }: { repos: RepoView[]; podium: number; now: Date }) {
  const most = momentum(repos[0], now);
  const rest = repos.slice(podium);
  return (
    <>
      <ol className="podium">
        {repos.slice(0, podium).map((repo, index) => (
          <PodiumCard key={repo.id} id={`project-${repo.id}`} topic="tools" first={index === 0} label={repoCategoryLabel(repo.category)} note={madeWith(repo)} number={index + 1}>
            <Name repo={repo} className="font-display text-[24px] leading-[1.15] sm:text-[30px]" />
            <p className="mb-5 mt-3 line-clamp-4 break-words text-[16px] leading-6">{repo.description}</p>
            <div className="mt-auto"><Stars repo={repo} /></div>
          </PodiumCard>
        ))}
      </ol>
      {rest.length > 0 && (
        <ol start={podium + 1} data-topic="tools" className="index mt-6">
          {rest.map((repo, index) => (
            <li key={repo.id} id={`project-${repo.id}`} style={barShare(momentum(repo, now), most)} className="grid scroll-mt-6 grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4 gap-y-2 target:bg-accent-tint lg:grid-cols-[2.25rem_minmax(0,1.1fr)_minmax(0,2fr)_15rem] lg:gap-x-8">
              <p className="font-display text-[24px] leading-7 tabular-nums">{podium + index + 1}</p>
              <Name repo={repo} className="text-[18px] font-semibold leading-7" />
              <p className="col-start-2 line-clamp-3 break-words text-[16px] leading-6 lg:col-start-3">{repo.description}</p>
              <div className="col-start-2 lg:col-start-4">
                <Stars repo={repo} />
                <p className="text-[14px] leading-6 text-muted">{madeWith(repo)}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
