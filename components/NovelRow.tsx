import Link from "next/link";
import type { Board, RankedNovel } from "@/lib/types";
import { formatWordCount, timeAgo } from "./format";

function subtitle(novel: RankedNovel, board: Board, now: number) {
  const recent = `最近 ${timeAgo(novel.lastTs, now)}`;
  if (board === "recommend") {
    return `推薦 ${novel.postCount} · ${novel.pushTotal} 推 · ${recent}`;
  }
  if (board === "discuss") {
    return `討論 ${novel.postCount} · ${novel.pushTotal} 推 · ${recent}`;
  }
  return (
    <>
      {novel.recommendCount > 0 && <>推薦 {novel.recommendCount} · </>}
      {novel.postCount} 篇討論 · {novel.pushTotal} 推 · {recent}
    </>
  );
}

export function NovelRow({
  novel,
  rank,
  max,
  now,
  board = "heat",
}: {
  novel: RankedNovel;
  rank?: number;
  max: number;
  now: number;
  board?: Board;
}) {
  const pct = Math.max(4, Math.round((novel.score / max) * 100));
  const words = formatWordCount(novel);
  return (
    <li>
      <Link
        href={`/novel/${encodeURIComponent(novel.id)}`}
        className="group flex items-center gap-4 rounded-xl border border-border bg-card px-4 py-3.5 transition hover:border-accent hover:shadow-sm sm:gap-5 sm:px-5"
      >
        {rank !== undefined && (
          <span
            className={`w-8 shrink-0 text-center text-xl font-bold tabular-nums ${
              rank <= 3 ? "text-accent" : "text-muted"
            }`}
          >
            {rank}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="truncate text-base font-semibold group-hover:text-accent sm:text-lg">{novel.name}</h3>
            {words && (
              <span className="rounded bg-border/70 px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted">{words}</span>
            )}
            {novel.hasTxt && (
              <span className="rounded bg-accent-soft px-1.5 py-0.5 text-xs font-medium text-accent">可下載 TXT</span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted">{subtitle(novel, board, now)}</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border">
            <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="hidden w-16 shrink-0 text-right sm:block">
          <div className="text-lg font-bold tabular-nums">{Math.round(novel.score)}</div>
          <div className="text-xs text-muted">熱度</div>
        </div>
      </Link>
    </li>
  );
}
