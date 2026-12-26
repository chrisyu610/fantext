import {
  bookMatchesQuery,
  expandNames,
  isWeakRecord,
  pickBestMatch,
  searchQueries,
  sleep,
  uniqueNames,
  wordCountLabelFromNumber,
} from "./qidian-meta";
import { toTraditional } from "./normalize";
import type { BookMeta } from "./types";

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

interface FanqieSearchHit {
  title?: string;
  book_id?: string;
  author?: string;
  genre?: string | number;
  abstract?: string;
  creation_status?: string | number;
}

interface FanqiePage {
  bookName?: string;
  bookId?: string;
  author?: string;
  authorName?: string;
  abstract?: string;
  description?: string;
  wordNumber?: number;
  lastChapterTitle?: string;
  creationStatus?: string | number;
  genre?: string | number;
}

function isNovelGenre(genre: string | number | undefined): boolean {
  return String(genre ?? "0") === "0";
}

function serialStatus(value: string | number | undefined): string | undefined {
  if (value === undefined || value === "") return undefined;
  return String(value) === "0" ? "完結" : "連載中";
}

function extractInitialState(html: string): { page?: FanqiePage } | null {
  const marker = "__INITIAL_STATE__=";
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const start = idx + marker.length;
  if (html[start] !== "{") return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return JSON.parse(html.slice(start, i + 1)) as { page?: FanqiePage };
      }
    }
  }
  return null;
}

async function searchFanqie(query: string): Promise<FanqieSearchHit[]> {
  const url = `https://novel.snssdk.com/api/novel/channel/homepage/search/search/v1/?aid=1967&q=${encodeURIComponent(query)}&offset=0`;
  const res = await fetch(url, {
    headers: {
      "user-agent": DESKTOP_UA,
      accept: "application/json",
      referer: "https://fanqienovel.com/",
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`fanqie search ${res.status}`);
  const json = (await res.json()) as { data?: { ret_data?: FanqieSearchHit[] } };
  return json.data?.ret_data ?? [];
}

export async function fetchFanqieBookMeta(id: string, fetchedAt = Date.now()): Promise<BookMeta | null> {
  const url = `https://fanqienovel.com/page/${id}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          "user-agent": DESKTOP_UA,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "zh-CN,zh;q=0.9",
        },
        signal: AbortSignal.timeout(15_000),
      });
      const html = await res.text();
      const page = extractInitialState(html)?.page;
      if (!res.ok || !page?.bookName) {
        await sleep(700 * (attempt + 1));
        continue;
      }
      if (!isNovelGenre(page.genre)) return null;
      const wordCount = typeof page.wordNumber === "number" ? page.wordNumber : undefined;
      if (isWeakRecord(undefined, undefined, wordCount)) return null;
      const author = page.author || page.authorName;
      const synopsis = (page.abstract || page.description || "").trim();
      return {
        status: "ok",
        fetchedAt,
        source: "fanqie",
        sourceId: String(page.bookId ?? id),
        sourceUrl: `https://fanqienovel.com/page/${page.bookId ?? id}`,
        matchedName: toTraditional(page.bookName),
        author: author ? toTraditional(author) : undefined,
        wordCount,
        wordCountLabel: wordCount ? wordCountLabelFromNumber(wordCount) : undefined,
        synopsis: synopsis ? toTraditional(synopsis) : undefined,
        latestChapter: page.lastChapterTitle ? toTraditional(page.lastChapterTitle.trim()) : undefined,
        serialStatus: serialStatus(page.creationStatus),
      };
    } catch {
      await sleep(700 * (attempt + 1));
    }
  }
  return null;
}

export async function lookupFanqieMeta(names: string[]): Promise<BookMeta | null> {
  const fetchedAt = Date.now();
  const queryNames = uniqueNames(names);
  const queries = searchQueries(queryNames).slice(0, 6);
  for (const query of queries) {
    try {
      const hits = (await searchFanqie(query)).filter((hit) => isNovelGenre(hit.genre) && hit.title && hit.book_id);
      const match = pickBestMatch(
        hits.map((hit) => ({ bName: hit.title, bAuth: hit.author })),
        queryNames,
      );
      if (!match?.bName) continue;
      const hit = hits.find((row) => row.title === match.bName && row.author === match.bAuth) ?? hits.find((row) => row.title === match.bName);
      if (!hit?.book_id) continue;
      const page = await fetchFanqieBookMeta(hit.book_id, fetchedAt);
      if (page && bookMatchesQuery(expandNames(queryNames), page.matchedName, page.author)) return page;
    } catch {
      await sleep(500);
    }
  }
  return null;
}
