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
const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

interface ZonghengHit {
  bookId?: number;
  name?: string;
  authorName?: string;
  serialStatus?: number;
  chapterName?: string;
  description?: string;
  totalWord?: number;
}

function stripHtml(input: string): string {
  return input.replace(/<[^>]+>/g, "").trim();
}

function serialStatus(value: number | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value === 1 ? "完結" : "連載中";
}

function metaContent(html: string, property: string): string | undefined {
  const match = html.match(new RegExp(`<meta[^>]+(?:property|name)="${property}"[^>]+content="([^"]*)"`, "i"));
  return match?.[1];
}

function toMeta(hit: ZonghengHit, fetchedAt: number): BookMeta | null {
  const name = hit.name ? stripHtml(hit.name) : "";
  if (!name || !hit.bookId) return null;
  const wordCount = typeof hit.totalWord === "number" ? hit.totalWord : undefined;
  if (isWeakRecord(undefined, undefined, wordCount)) return null;
  return {
    status: "ok",
    fetchedAt,
    source: "zongheng",
    sourceId: String(hit.bookId),
    sourceUrl: `https://www.zongheng.com/detail/${hit.bookId}`,
    matchedName: toTraditional(name),
    author: hit.authorName ? toTraditional(hit.authorName) : undefined,
    wordCount,
    wordCountLabel: wordCount ? wordCountLabelFromNumber(wordCount) : undefined,
    synopsis: hit.description ? toTraditional(stripHtml(hit.description)) : undefined,
    latestChapter: hit.chapterName ? toTraditional(stripHtml(hit.chapterName)) : undefined,
    serialStatus: serialStatus(hit.serialStatus),
  };
}

async function searchZongheng(query: string): Promise<ZonghengHit[]> {
  const url = `https://search.zongheng.com/search/book?keyword=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      "user-agent": DESKTOP_UA,
      accept: "application/json,text/html",
      referer: "https://www.zongheng.com/",
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`zongheng search ${res.status}`);
  const json = (await res.json()) as { data?: { datas?: { list?: ZonghengHit[] } } };
  return json.data?.datas?.list ?? [];
}

export async function fetchZonghengBookMeta(id: string, fetchedAt = Date.now()): Promise<BookMeta | null> {
  const url = `https://m.zongheng.com/book/${id}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          "user-agent": MOBILE_UA,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "zh-CN,zh;q=0.9",
        },
        signal: AbortSignal.timeout(15_000),
      });
      const html = await res.text();
      if (!res.ok) {
        await sleep(700 * (attempt + 1));
        continue;
      }
      const bookName = metaContent(html, "og:novel:book_name") || metaContent(html, "og:title");
      const author = metaContent(html, "og:novel:author");
      const latest =
        html.match(/class="de-update-chapter[\s\S]*?<em title="最近更新"><\/em>([^<]+)/)?.[1]?.trim() ||
        html.match(/最新章节：([^。<]+)/)?.[1]?.trim();
      const wordsLabel = html.match(/([\d.]+)\s*万字/)?.[1];
      const wordCount = wordsLabel ? Math.round(Number(wordsLabel) * 10_000) : undefined;
      const synopsis =
        html.match(/<textarea hidden>([\s\S]*?)<\/textarea>/)?.[1]?.trim() ||
        metaContent(html, "og:description");
      const statusText = html.match(/<span>(连载中|完结|完結)<\/span>/)?.[1];
      if (!bookName) return null;
      if (isWeakRecord(undefined, undefined, wordCount)) return null;
      return {
        status: "ok",
        fetchedAt,
        source: "zongheng",
        sourceId: id,
        sourceUrl: `https://www.zongheng.com/detail/${id}`,
        matchedName: toTraditional(bookName),
        author: author ? toTraditional(author) : undefined,
        wordCount,
        wordCountLabel: wordCount ? wordCountLabelFromNumber(wordCount) : undefined,
        synopsis: synopsis ? toTraditional(stripHtml(synopsis)) : undefined,
        latestChapter: latest ? toTraditional(latest) : undefined,
        serialStatus: statusText ? toTraditional(statusText) : undefined,
      };
    } catch {
      await sleep(700 * (attempt + 1));
    }
  }
  return null;
}

export async function lookupZonghengMeta(names: string[]): Promise<BookMeta | null> {
  const fetchedAt = Date.now();
  const queryNames = uniqueNames(names);
  const queries = searchQueries(queryNames).slice(0, 6);
  for (const query of queries) {
    try {
      const hits = (await searchZongheng(query)).map((hit) => ({
        ...hit,
        name: hit.name ? stripHtml(hit.name) : hit.name,
      }));
      const match = pickBestMatch(
        hits.map((hit) => ({
          bName: hit.name,
          bAuth: hit.authorName,
          cnt: hit.totalWord ? `${hit.totalWord}字` : undefined,
        })),
        queryNames,
      );
      if (!match?.bName) continue;
      const hit = hits.find((row) => row.name === match.bName && row.authorName === match.bAuth) ?? hits.find((row) => row.name === match.bName);
      const meta = hit ? toMeta(hit, fetchedAt) : null;
      if (meta && bookMatchesQuery(expandNames(queryNames), meta.matchedName, meta.author)) return meta;
    } catch {
      await sleep(500);
    }
  }
  return null;
}
