import { fetchFanqieBookMeta, lookupFanqieMeta } from "./fanqie-meta";
import { toSimplified } from "./normalize";
import {
  bookMatchesQuery,
  expandNames,
  fetchQidianBookMeta,
  lookupQidianMeta,
  metaKey,
  sleep,
  uniqueNames,
} from "./qidian-meta";

function preferredQueryNames(names: string[]): string[] {
  const unique = uniqueNames(names);
  return unique.filter((name) => {
    const key = metaKey(name);
    return !unique.some((other) => {
      const otherKey = metaKey(other);
      return otherKey.length >= key.length + 4 && otherKey.includes(key);
    });
  });
}
import type { BookMeta } from "./types";
import { fetchZonghengBookMeta, lookupZonghengMeta } from "./zongheng-meta";

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const QIDIAN_BOOK_ID =
  /(?:book\.qidian\.com\/info\/|(?:www\.|m\.)?qidian\.com\/(?:book|chapter)\/)(\d{5,})/g;
const FANQIE_BOOK_ID = /fanqienovel\.com\/page\/(\d{10,})/g;
const ZONGHENG_BOOK_ID =
  /(?:(?:www\.|m\.)?zongheng\.com\/(?:detail|book)\/|book\.zongheng\.com\/book\/)(\d{4,})/g;

const webSearchState = {
  soBlocked: false,
  googleBlocked: false,
  baiduBlocked: false,
};

function looksBlocked(html: string, finalUrl = ""): boolean {
  const haystack = `${finalUrl}\n${html.slice(0, 2500)}`;
  return /安全验证|百度安全验证|验证码|unusual traffic|sorry\/index|Captcha|enablejs|bioc-static|wappass\.baidu|360安全验证/i.test(
    haystack,
  );
}

async function fetchWebHtml(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "user-agent": DESKTOP_UA,
        accept: "text/html,application/xhtml+xml",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
      signal: AbortSignal.timeout(15_000),
      redirect: "follow",
    });
    const html = await res.text();
    if (!res.ok || looksBlocked(html, res.url) || html.length < 6000) return null;
    return html;
  } catch {
    return null;
  }
}

function decodedHtml(html: string): string {
  return html.replace(/\\\//g, "/").replace(/&amp;/g, "&");
}

function collectMdUrls(html: string): string {
  const urls = [...html.matchAll(/data-mdurl="([^"]+)"/g)].map((match) => match[1]);
  return urls.join("\n");
}

function extractIds(html: string, pattern: RegExp): string[] {
  const ids = new Set<string>();
  const haystack = `${decodedHtml(html)}\n${collectMdUrls(html)}`;
  for (const match of haystack.matchAll(pattern)) ids.add(match[1]);
  return [...ids];
}

function extractQidianIds(html: string): string[] {
  const ids = new Set(extractIds(html, QIDIAN_BOOK_ID));
  for (const match of html.matchAll(/[?&]u=a1([A-Za-z0-9+/_=-]+)/g)) {
    try {
      const url = Buffer.from(match[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      for (const id of url.matchAll(QIDIAN_BOOK_ID)) ids.add(id[1]);
    } catch {
      /* ignore malformed redirects */
    }
  }
  for (const match of decodedHtml(html).matchAll(/\/url\?q=([^&"]+)/g)) {
    try {
      const url = decodeURIComponent(match[1]);
      for (const id of url.matchAll(QIDIAN_BOOK_ID)) ids.add(id[1]);
      for (const id of url.matchAll(FANQIE_BOOK_ID)) ids.add(`fanqie:${id[1]}`);
    } catch {
      /* ignore malformed google redirects */
    }
  }
  return [...ids];
}

async function searchOfficialPages(query: string): Promise<{ html: string; qidian: string[]; fanqie: string[]; zongheng: string[] }> {
  const pages: string[] = [];
  const qidian = new Set<string>();
  const fanqie = new Set<string>();
  const zongheng = new Set<string>();
  const simplified = toSimplified(query).trim();
  const searches = [simplified, `${simplified} 小说`];

  const ingest = (html: string) => {
    pages.push(html);
    for (const id of extractQidianIds(html)) {
      if (id.startsWith("fanqie:")) fanqie.add(id.slice(7));
      else qidian.add(id);
    }
    for (const id of extractIds(html, FANQIE_BOOK_ID)) fanqie.add(id);
    for (const id of extractIds(html, ZONGHENG_BOOK_ID)) zongheng.add(id);
  };

  for (const q of searches) {
    if (!webSearchState.soBlocked) {
      const html = await fetchWebHtml(`https://www.so.com/s?q=${encodeURIComponent(q)}`);
      if (!html) webSearchState.soBlocked = true;
      else ingest(html);
      await sleep(500);
    }
    if (!qidian.size && !fanqie.size && !zongheng.size && !webSearchState.googleBlocked) {
      const html = await fetchWebHtml(`https://www.google.com/search?q=${encodeURIComponent(q)}&hl=zh-CN&num=10`);
      if (!html) webSearchState.googleBlocked = true;
      else ingest(html);
      await sleep(400);
    }
    if (!qidian.size && !fanqie.size && !zongheng.size && !webSearchState.baiduBlocked) {
      const html = await fetchWebHtml(`https://www.baidu.com/s?wd=${encodeURIComponent(q)}`);
      if (!html) webSearchState.baiduBlocked = true;
      else ingest(html);
      await sleep(800);
    }
    if (qidian.size || fanqie.size || zongheng.size) break;
  }

  return {
    html: pages.join("\n"),
    qidian: [...qidian].slice(0, 5),
    fanqie: [...fanqie].slice(0, 5),
    zongheng: [...zongheng].slice(0, 5),
  };
}

async function lookupByOfficialWebSearch(queryNames: string[], fetchedAt: number): Promise<BookMeta | null> {
  const names = expandNames(queryNames);
  const primary = names.find((name) => metaKey(name).length >= 4);
  if (!primary) return null;
  const found = await searchOfficialPages(primary);

  for (const id of found.qidian) {
    const meta = await fetchQidianBookMeta(id, fetchedAt);
    if (!meta) continue;
    if (bookMatchesQuery(names, meta.matchedName, meta.author)) return meta;
  }
  for (const id of found.fanqie) {
    const meta = await fetchFanqieBookMeta(id, fetchedAt);
    if (!meta) continue;
    if (bookMatchesQuery(names, meta.matchedName, meta.author)) return meta;
  }
  for (const id of found.zongheng) {
    const meta = await fetchZonghengBookMeta(id, fetchedAt);
    if (!meta) continue;
    if (bookMatchesQuery(names, meta.matchedName, meta.author)) return meta;
  }
  return null;
}

function chapterNumber(text: string | undefined): number | undefined {
  if (!text) return undefined;
  const labeled = text.match(/第\s*(\d{1,5})\s*[章回]/);
  if (labeled) return Number(labeled[1]);
  const bare = text.match(/(?:^|[^\d])(\d{2,5})\s*[章回](?:\s|$)/);
  if (bare) return Number(bare[1]);
  return undefined;
}

function progressHint(names: string[]): number | undefined {
  let max = 0;
  for (const name of names) {
    const labeled = name.match(/(\d{2,5})\s*[章回]/);
    const attached = name.match(/[^\d\s](\d{3,5})\s*$/);
    const attachedNum = Number(attached?.[1] ?? 0);
    const n = Number(labeled?.[1] ?? (attachedNum >= 1900 && attachedNum <= 2100 ? 0 : attachedNum));
    if (n > max) max = n;
  }
  return max >= 50 ? max : undefined;
}

function conflictsWithProgress(meta: BookMeta, hint: number | undefined): boolean {
  if (!hint) return false;
  const latest = chapterNumber(meta.latestChapter);
  if (!latest) return false;
  return hint > latest + 40 && hint > latest * 1.4;
}

function acceptMatch(meta: BookMeta | null, hint: number | undefined): BookMeta | null {
  if (!meta || meta.status !== "ok") return null;
  return conflictsWithProgress(meta, hint) ? null : meta;
}

export async function lookupOfficialMeta(names: string[], progress?: number): Promise<BookMeta> {
  const fetchedAt = Date.now();
  const queryNames = preferredQueryNames(names);
  const hint = progress && progress >= 50 ? progress : progressHint(names);
  let qidianError: Error | null = null;

  try {
    const qidian = acceptMatch(await lookupQidianMeta(queryNames, { web: false }), hint);
    if (qidian) return qidian;
  } catch (err) {
    qidianError = err instanceof Error ? err : new Error(String(err));
  }

  const fanqie = acceptMatch(await lookupFanqieMeta(queryNames), hint);
  if (fanqie) return fanqie;

  const zongheng = acceptMatch(await lookupZonghengMeta(queryNames), hint);
  if (zongheng) return zongheng;

  const webHit = acceptMatch(await lookupByOfficialWebSearch(queryNames, fetchedAt), hint);
  if (webHit) return webHit;

  if (qidianError) throw qidianError;
  return { status: "miss", fetchedAt };
}

export const META_SOURCE_LABELS: Record<NonNullable<BookMeta["source"]>, string> = {
  qidian: "起點中文網",
  fanqie: "番茄小說",
  zongheng: "縱橫中文網",
};
