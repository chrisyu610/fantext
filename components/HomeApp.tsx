"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LiveResults } from "@/components/LiveResults";
import { NovelRow } from "@/components/NovelRow";
import { dateStr } from "@/components/format";
import { BOARDS, getRanking, PERIODS, searchNovels, withBasePath, type Catalog } from "@/lib/rank";
import type { Board, Period } from "@/lib/types";

function rankingHref(period: Period, board: Board) {
  const params = new URLSearchParams();
  if (period !== "30d") params.set("period", period);
  if (board !== "heat") params.set("board", board);
  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}

export function HomeApp({ catalog }: { catalog: Catalog }) {
  const sp = useSearchParams();
  const q = (sp.get("q") ?? "").trim().slice(0, 50);
  const periodParam = sp.get("period");
  const period: Period = PERIODS.some((p) => p.id === periodParam) ? (periodParam as Period) : "30d";
  const boardParam = sp.get("board");
  const board: Board = BOARDS.some((b) => b.id === boardParam) ? (boardParam as Board) : "heat";
  const boardLabel = BOARDS.find((b) => b.id === board)?.label ?? "綜合";

  const now = catalog.rankedAt;
  const results = q ? searchNovels(catalog, q) : null;
  const ranking = q ? [] : getRanking(catalog, period, board).slice(0, 100);
  const list = results ?? ranking;
  const max = Math.max(1, ...list.map((n) => n.score));

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 sm:px-6">
      <header className="pt-10 pb-6 sm:pt-14">
        <p className="text-sm font-medium tracking-widest text-accent">PTT · CFantasy</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">玄幻書庫</h1>
        <p className="mt-3 text-muted">
          統計玄幻小說板的推薦、實況與討論，依討論熱度排出小說榜單。
        </p>
        <form action={withBasePath("/")} method="get" className="mt-6 flex gap-2" role="search">
          <input
            type="search"
            key={q}
            name="q"
            defaultValue={q}
            placeholder="搜尋書名，例如：仙人消失之後"
            aria-label="搜尋小說"
            className="min-w-0 flex-1 rounded-xl border border-border bg-card px-4 py-3 text-base outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
          <button
            type="submit"
            className="shrink-0 rounded-xl bg-accent px-5 py-3 font-medium text-white transition hover:opacity-90"
          >
            搜尋
          </button>
        </form>
      </header>

      {q ? (
        <section>
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">
              「{q}」的搜尋結果
              <span className="ml-2 text-sm font-normal text-muted">{list.length} 本</span>
            </h2>
            <Link href="/" className="text-sm text-accent hover:underline">
              返回排行榜
            </Link>
          </div>
          {list.length === 0 ? (
            <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted">
              排行榜中沒有符合的小說。可以試試書名的部分字詞，或參考下方的看板即時搜尋結果。
            </p>
          ) : (
            <ul className="space-y-3">
              {list.map((n) => (
                <NovelRow key={n.id} novel={n} max={max} now={now} />
              ))}
            </ul>
          )}
          <LiveResults query={q} />
        </section>
      ) : (
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{boardLabel}排行榜</h2>
            <div className="flex flex-wrap items-center gap-2">
              <nav className="flex rounded-lg border border-border bg-card p-1 text-sm" aria-label="榜別">
                {BOARDS.map((b) => (
                  <Link
                    key={b.id}
                    href={rankingHref(period, b.id)}
                    aria-current={b.id === board ? "page" : undefined}
                    className={`rounded-md px-3 py-1.5 transition ${
                      b.id === board ? "bg-accent text-white" : "text-muted hover:text-foreground"
                    }`}
                  >
                    {b.label}
                  </Link>
                ))}
              </nav>
              <nav className="flex rounded-lg border border-border bg-card p-1 text-sm" aria-label="統計區間">
                {PERIODS.map((p) => (
                  <Link
                    key={p.id}
                    href={rankingHref(p.id, board)}
                    aria-current={p.id === period ? "page" : undefined}
                    className={`rounded-md px-3 py-1.5 transition ${
                      p.id === period ? "bg-accent text-white" : "text-muted hover:text-foreground"
                    }`}
                  >
                    {p.label}
                  </Link>
                ))}
              </nav>
            </div>
          </div>
          <ul className="space-y-3">
            {ranking.map((n, i) => (
              <NovelRow key={n.id} novel={n} rank={i + 1} max={max} now={now} board={board} />
            ))}
          </ul>
        </section>
      )}

      <footer className="mt-12 border-t border-border pt-6 text-xs leading-relaxed text-muted">
        <p>
          資料來源：PTT CFantasy 板公開文章標題與推文數，共 {catalog.postCount.toLocaleString()} 篇，最新到 {dateStr(catalog.updatedAt)}。
          綜合熱度 = 各篇文章（推薦 ×3、討論 ×2、實況 ×1）以推文與回應數加權後加總；推薦榜／討論榜只統計對應標籤；嘗毒等負面標籤不計入。
        </p>
        <p className="mt-2">本站不存放未經授權的小說全文，請支持作者與正版平台。字數、簡介與最新章節取自起點、番茄、縱橫等正版平台公開書目，僅供對照。</p>
      </footer>
    </div>
  );
}
