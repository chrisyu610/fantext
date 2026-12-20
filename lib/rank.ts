import { postWeight } from "./aggregate";
import { normalizeKey } from "./normalize";
import type { Board, Novel, NovelPost, Period, RankedNovel } from "./types";

export interface Catalog {
  updatedAt: number;
  generatedAt: number;
  rankedAt: number;
  postCount: number;
  novels: Novel[];
}

const DAY = 86_400_000;

export const PERIODS: { id: Period; label: string; days: number | null }[] = [
  { id: "7d", label: "本週", days: 7 },
  { id: "30d", label: "本月", days: 30 },
  { id: "90d", label: "近三月", days: 90 },
  { id: "all", label: "全部", days: null },
];

export const BOARDS: { id: Board; label: string }[] = [
  { id: "heat", label: "綜合" },
  { id: "recommend", label: "推薦" },
  { id: "discuss", label: "討論" },
];

function filterByBoard(posts: NovelPost[], board: Board): NovelPost[] {
  if (board === "recommend") return posts.filter((p) => p.tag === "推薦");
  if (board === "discuss") return posts.filter((p) => p.tag === "討論");
  return posts;
}

export function rankOne(n: Novel, since: number | null, board: Board = "heat"): RankedNovel | null {
  const inPeriod = since === null ? n.posts : n.posts.filter((p) => p.ts >= since);
  const posts = filterByBoard(inPeriod, board);
  if (!posts.length) return null;
  let score = 0;
  let pushTotal = 0;
  let commentTotal = 0;
  let recommendCount = 0;
  for (const p of posts) {
    score += postWeight(p);
    pushTotal += Math.max(0, p.push);
    commentTotal += p.comments;
    if (p.tag === "推薦") recommendCount++;
  }
  return { ...n, posts, score, postCount: posts.length, pushTotal, commentTotal, recommendCount };
}

export function getRanking(catalog: Catalog, period: Period, board: Board = "heat"): RankedNovel[] {
  const days = PERIODS.find((p) => p.id === period)?.days ?? null;
  const since = days === null ? null : catalog.rankedAt - days * DAY;
  return catalog.novels
    .map((n) => rankOne(n, since, board))
    .filter((n): n is RankedNovel => n !== null)
    .sort((a, b) => b.score - a.score);
}

export function getNovel(catalog: Catalog, rawId: string): RankedNovel | null {
  let id = rawId;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    /* keep raw */
  }
  const n = catalog.novels.find((x) => x.id === id || x.id === rawId);
  return n ? rankOne(n, null) : null;
}

export function searchNovels(catalog: Catalog, query: string): RankedNovel[] {
  const q = normalizeKey(query);
  if (!q) return [];
  const results: { n: RankedNovel; rel: number }[] = [];
  for (const novel of catalog.novels) {
    const names = [novel.name, ...novel.aliases].map(normalizeKey);
    let rel = 0;
    if (names.some((k) => k === q)) rel = 4;
    else if (names.some((k) => k.startsWith(q))) rel = 3;
    else if (names.some((k) => k.includes(q))) rel = 2;
    else if (novel.posts.some((p) => normalizeKey(p.title).includes(q))) rel = 1;
    if (!rel) continue;
    const ranked = rankOne(novel, null);
    if (ranked) results.push({ n: ranked, rel });
  }
  return results.sort((a, b) => b.rel - a.rel || b.n.score - a.n.score).map((r) => r.n);
}

export function pttUrl(aid: string): string {
  return `https://www.ptt.cc/bbs/CFantasy/${aid}.html`;
}

export function isStaticSite(): boolean {
  return process.env.NEXT_PUBLIC_GITHUB_PAGES === "1";
}

export function withBasePath(path: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  if (!path.startsWith("/")) return `${base}/${path}`;
  return `${base}${path}`;
}
