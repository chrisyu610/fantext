import { normalizeKey, toSimplified, toTraditional } from "./normalize";
import type { BookMeta } from "./types";

const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const PAGE_CONTEXT =
  /<script id="vite-plugin-ssr_pageContext" type="application\/json">([\s\S]*?)<\/script>/;

const QIDIAN_BOOK_ID =
  /(?:book\.qidian\.com\/info\/|(?:www\.|m\.)?qidian\.com\/(?:book|chapter)\/)(\d{5,})/g;

export interface QidianRecord {
  bName?: string;
  bAuth?: string;
  cnt?: string;
  desc?: string;
  lastChapterName?: string;
  state?: string;
  bid?: number;
  recomendCnt?: number;
}

interface QidianBookInfo {
  bookName?: string;
  authorName?: string;
  wordsCnt?: number;
  bookStatus?: string;
  desc?: string;
  updChapterName?: string;
}

const webSearchState = {
  googleBlocked: false,
  baiduBlocked: false,
};

export function parseWordCount(label: string | undefined): number | undefined {
  if (!label) return undefined;
  const text = label.replace(/,/g, "").trim();
  const wan = text.match(/^([\d.]+)\s*万/);
  if (wan) {
    const n = Number(wan[1]);
    return Number.isFinite(n) ? Math.round(n * 10_000) : undefined;
  }
  const exact = text.match(/^(\d+)\s*字?$/);
  if (exact) return Number(exact[1]);
  return undefined;
}

export function parseQidianSearchHtml(html: string): QidianRecord[] {
  const m = html.match(PAGE_CONTEXT);
  if (!m) throw new Error("qidian search page missing metadata");
  const json = JSON.parse(m[1]) as {
    pageContext?: { pageProps?: { pageData?: { bookInfo?: { records?: QidianRecord[] } } } };
  };
  return json.pageContext?.pageProps?.pageData?.bookInfo?.records ?? [];
}

export function metaKey(input: string): string {
  return normalizeKey(toSimplified(input));
}

function compareKey(input: string): string {
  return metaKey(input)
    .replace(/成為/g, "變成")
    .replace(/霍格華茲/g, "霍格沃茨")
    .replace(/佛地魔/g, "伏地魔")
    .replace(/以後/g, "之後")
    .replace(/躺者/g, "躺著")
    .replace(/秘籙/g, "秘錄")
    .replace(/聖炎/g, "聖焰")
    .replace(/蒸氣/g, "蒸汽")
    .replace(/人材/g, "人才")
    .replace(/狂言/g, "誑言")
    .replace(/獨斷千古/g, "獨斷萬古")
    .replace(/繼續遊戲/g, "繼承遊戲")
    .replace(/才出山/g, "再出山")
    .replace(/亡靈法師/g, "亡靈巫師");
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function wordCountLabelFromNumber(n: number): string {
  if (n >= 10_000) {
    const wan = n / 10_000;
    const digits = wan >= 100 ? 1 : 2;
    return `${Number(wan.toFixed(digits))}萬字`;
  }
  return `${n}字`;
}

export function uniqueNames(names: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const trimmed = name.trim();
    const key = metaKey(trimmed);
    if (key.length < 2 || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function expandNames(names: string[]): string[] {
  const out: string[] = [];
  const add = (value: string) => {
    const trimmed = value.replace(/^[\s:：\-–—~、，,.。]+|[\s:：\-–—~、，,.。]+$/g, "").trim();
    if (metaKey(trimmed).length >= 2) out.push(trimmed);
  };

  for (const raw of names) {
    add(raw);
    let s = raw.trim();
    s = s.replace(/^[〔【\[［(（][^〕】\]］)）]{1,20}[〕】\]］)）]\s*/, "");
    add(s);
    s = s.replace(/^(?:仙草|自薦|自荐|作品|老書|老书|推書|推书)[，,：:\-—\s]+/, "");
    add(s);

    const original = raw.match(/[（(]\s*原\s*([^）)]+)[）)]/);
    if (original) add(original[1]);
    add(raw.replace(/[（(][^）)]*[）)]/g, " "));
    add(raw.split(/[（(]/)[0] ?? "");
    add(s.replace(/[\-—–].*(?:進度|进度|番外|主線|主线).*$/u, ""));
    add(s.replace(/[，,].*(?:好看|仙草|再推|輕鬆|轻松|心得).*$/u, ""));
  }
  return uniqueNames(out);
}

function splitName(name: string): string[] {
  return name
    .split(/[。．.、，,：:；;！!？?\-—–|/／（）()【】\[\]〔〕「」『』《》〈〉]/)
    .map((part) => part.trim())
    .filter((part) => metaKey(part).length >= 2);
}

function titleAuthorGuess(name: string): { title: string; author: string } | null {
  const parts = splitName(name);
  if (parts.length < 2) return null;
  const author = parts[parts.length - 1];
  const title = parts.slice(0, -1).join("");
  const authorKey = metaKey(author);
  const titleKey = metaKey(title);
  if (authorKey.length < 2 || authorKey.length > 6 || titleKey.length < 2) return null;
  return { title, author };
}

function stripTitleTail(key: string): string {
  return key.replace(/[的了]+$/u, "");
}

function stripParticles(key: string): string {
  return key.replace(/[的了]/g, "");
}

function titleScore(queryKey: string, bookKey: string): number {
  queryKey = compareKey(queryKey);
  bookKey = compareKey(bookKey);
  if (queryKey.length < 2 || bookKey.length < 2) return 0;
  if (queryKey === bookKey) return 100;

  const queryCore = stripTitleTail(queryKey);
  const bookCore = stripTitleTail(bookKey);
  if (queryCore.length >= 5 && queryCore === bookCore) return 92;
  if (queryCore.length >= 5 && (bookKey === queryCore || queryKey === bookCore)) return 90;

  const queryBare = stripParticles(queryKey);
  const bookBare = stripParticles(bookKey);
  if (queryBare.length >= 6 && queryBare === bookBare) return 88;

  for (const prefix of ["我的", "這個", "这个", "我"]) {
    if (queryKey.length >= 5 && bookKey === `${metaKey(prefix)}${queryKey}`) return 86;
    if (bookKey.length >= 5 && queryKey === `${metaKey(prefix)}${bookKey}`) return 86;
  }

  if (
    bookKey.length >= 4 &&
    queryKey.includes(bookKey) &&
    queryKey.length - bookKey.length <= 6 &&
    bookKey.length / queryKey.length >= 0.65
  ) {
    const prefix = queryKey.slice(0, queryKey.indexOf(bookKey));
    const suffix = queryKey.slice(queryKey.indexOf(bookKey) + bookKey.length);
    const leftover = `${prefix}${suffix}`;
    if (!/^(非|不是|不)/.test(prefix) && !/^[的了啊呀吧呢]+$/.test(leftover)) return 78;
  }
  if (queryKey.length >= 6 && bookKey.includes(queryKey)) {
    const index = bookKey.indexOf(queryKey);
    const prefix = bookKey.slice(0, index);
    const suffix = bookKey.slice(index + queryKey.length);
    if (!prefix && suffix.length <= 3 && !/^之/.test(suffix)) return 72;
    if (!suffix && /^(西幻|北美|都市|玄幻|仙俠)/.test(prefix) && prefix.length <= 4) return 72;
  }

  return 0;
}

export function isWeakRecord(cnt: string | undefined, recomendCnt: number | undefined, wordsCnt?: number): boolean {
  const words = wordsCnt ?? parseWordCount(cnt) ?? 0;
  const rec = recomendCnt ?? 0;
  if (recomendCnt !== undefined && rec < 200 && words > 0 && words < 200_000) return true;
  return words > 0 && words < 20_000 && rec < 200;
}

function recordScore(queryNames: string[], record: QidianRecord): number {
  if (!record.bName) return 0;
  const bookKey = compareKey(record.bName);
  const authorKey = record.bAuth ? metaKey(record.bAuth) : "";
  let best = 0;
  for (const name of queryNames) {
    const queryKey = compareKey(name);
    best = Math.max(best, titleScore(name, record.bName));
    const guess = titleAuthorGuess(name);
    if (guess && compareKey(guess.title) === bookKey && authorKey && metaKey(guess.author) === authorKey) {
      best = Math.max(best, 96);
    }
    if (
      bookKey.length >= 2 &&
      authorKey.length >= 2 &&
      queryKey.includes(bookKey) &&
      queryKey.includes(authorKey) &&
      queryKey.length <= bookKey.length + authorKey.length + 2
    ) {
      best = Math.max(best, 94);
    }
  }
  return best;
}

export function bookMatchesQuery(queryNames: string[], bookName: string | undefined, author?: string): boolean {
  return recordScore(expandNames(queryNames), { bName: bookName, bAuth: author }) >= 46;
}

export function searchQueries(names: string[]): string[] {
  const queries: string[] = [];
  for (const name of expandNames(names)) {
    const simplified = toSimplified(name).trim();
    if (simplified) queries.push(simplified);
    const stripped = metaKey(name);
    if (stripped.length >= 2) queries.push(stripped);
    for (const part of splitName(name)) queries.push(toSimplified(part).trim());
    const guess = titleAuthorGuess(name);
    if (guess) {
      queries.push(toSimplified(guess.title).trim());
      queries.push(toSimplified(`${guess.title} ${guess.author}`).trim());
    }
  }
  return [...new Set(queries.filter((q) => metaKey(q).length >= 2))].slice(0, 12);
}

export function pickBestMatch(records: QidianRecord[], queryNames: string[]): QidianRecord | null {
  const names = expandNames(queryNames);
  const hits = records
    .filter((record) => !isWeakRecord(record.cnt, record.recomendCnt))
    .map((record) => ({ record, score: recordScore(names, record) }))
    .filter((item) => item.score >= 46)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.record.recomendCnt ?? 0) - (a.record.recomendCnt ?? 0) ||
        (parseWordCount(b.record.cnt) ?? 0) - (parseWordCount(a.record.cnt) ?? 0),
    );
  if (!hits.length) return null;
  if (hits.length > 1 && hits[0].score < 90 && hits[0].score === hits[1].score) return null;
  return hits[0].record;
}

function toBookMeta(record: QidianRecord, fetchedAt: number): BookMeta {
  const wordCountLabel = record.cnt ? toTraditional(record.cnt).replace(/万/g, "萬") : undefined;
  return {
    status: "ok",
    fetchedAt,
    source: "qidian",
    sourceId: record.bid ? String(record.bid) : undefined,
    sourceUrl: record.bid ? `https://www.qidian.com/book/${record.bid}/` : undefined,
    matchedName: record.bName ? toTraditional(record.bName) : undefined,
    author: record.bAuth ? toTraditional(record.bAuth) : undefined,
    wordCount: parseWordCount(record.cnt),
    wordCountLabel,
    synopsis: record.desc ? toTraditional(record.desc.trim()) : undefined,
    latestChapter: record.lastChapterName ? toTraditional(record.lastChapterName.trim()) : undefined,
    serialStatus: record.state ? toTraditional(record.state) : undefined,
  };
}

function toBookMetaFromPage(id: string, info: QidianBookInfo, fetchedAt: number): BookMeta | null {
  if (!info.bookName) return null;
  const wordCount = typeof info.wordsCnt === "number" ? info.wordsCnt : undefined;
  return {
    status: "ok",
    fetchedAt,
    source: "qidian",
    sourceId: id,
    sourceUrl: `https://www.qidian.com/book/${id}/`,
    matchedName: toTraditional(info.bookName),
    author: info.authorName ? toTraditional(info.authorName) : undefined,
    wordCount,
    wordCountLabel: wordCount ? wordCountLabelFromNumber(wordCount) : undefined,
    synopsis: info.desc ? toTraditional(info.desc.trim()) : undefined,
    latestChapter: info.updChapterName ? toTraditional(info.updChapterName.trim()) : undefined,
    serialStatus: info.bookStatus ? toTraditional(info.bookStatus) : undefined,
  };
}

async function fetchSearchHtml(query: string): Promise<string> {
  const url = `https://m.qidian.com/soushu/${encodeURIComponent(query)}.html`;
  let lastError = "qidian search failed";
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          "user-agent": UA,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "zh-CN,zh;q=0.9",
        },
        signal: AbortSignal.timeout(12_000),
      });
      const html = await res.text();
      if (res.ok && html.includes("vite-plugin-ssr_pageContext")) {
        parseQidianSearchHtml(html);
        return html;
      }
      lastError = `qidian search ${res.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await sleep(800 * (attempt + 1));
  }
  throw new Error(lastError);
}

async function fetchBookInfo(id: string): Promise<QidianBookInfo | null> {
  const url = `https://m.qidian.com/book/${id}/`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          "user-agent": UA,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "zh-CN,zh;q=0.9",
        },
        signal: AbortSignal.timeout(12_000),
      });
      const html = await res.text();
      const m = html.match(PAGE_CONTEXT);
      if (res.ok && m) {
        const json = JSON.parse(m[1]) as {
          pageContext?: { pageProps?: { pageData?: { bookInfo?: QidianBookInfo } } };
        };
        return json.pageContext?.pageProps?.pageData?.bookInfo ?? null;
      }
    } catch {
      /* retry */
    }
    await sleep(700 * (attempt + 1));
  }
  return null;
}

function extractQidianBookIds(html: string): string[] {
  const ids = new Set<string>();
  const decoded = html.replace(/\\\//g, "/").replace(/&amp;/g, "&");
  for (const match of decoded.matchAll(QIDIAN_BOOK_ID)) ids.add(match[1]);
  for (const match of html.matchAll(/[?&]u=a1([A-Za-z0-9+/_=-]+)/g)) {
    try {
      const url = Buffer.from(match[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      for (const id of url.matchAll(QIDIAN_BOOK_ID)) ids.add(id[1]);
    } catch {
      /* ignore malformed redirects */
    }
  }
  for (const match of decoded.matchAll(/\/url\?q=([^&"]+)/g)) {
    try {
      const url = decodeURIComponent(match[1]);
      for (const id of url.matchAll(QIDIAN_BOOK_ID)) ids.add(id[1]);
    } catch {
      /* ignore malformed google redirects */
    }
  }
  return [...ids];
}

function looksBlocked(html: string, finalUrl = "", titleHint = ""): boolean {
  const haystack = `${titleHint}\n${finalUrl}\n${html.slice(0, 2500)}`;
  return /安全验证|百度安全验证|验证码|unusual traffic|sorry\/index|Captcha|enablejs|bioc-static|wappass\.baidu/i.test(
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

export function nearbySupportsQuery(html: string, id: string, queryKey: string): boolean {
  if (queryKey.length < 8) return false;
  const decoded = html.replace(/\\\//g, "/");
  let from = 0;
  while (from < decoded.length) {
    const idx = decoded.indexOf(id, from);
    if (idx < 0) break;
    const window = decoded.slice(Math.max(0, idx - 500), idx + 500);
    if (metaKey(window).includes(queryKey) || window.includes(queryKey)) return true;
    from = idx + id.length;
  }
  return false;
}

async function searchOfficialBookIds(query: string): Promise<{ ids: string[]; html: string }> {
  const ids = new Set<string>();
  const pages: string[] = [];
  const simplified = toSimplified(query).trim();
  const searches = [`${simplified} 起点`, `site:qidian.com ${simplified}`];

  for (const q of searches) {
    if (!webSearchState.googleBlocked) {
      const html = await fetchWebHtml(`https://www.google.com/search?q=${encodeURIComponent(q)}&hl=zh-CN&num=10`);
      if (!html) webSearchState.googleBlocked = true;
      else {
        pages.push(html);
        for (const id of extractQidianBookIds(html)) ids.add(id);
      }
      await sleep(400);
    }
    if (!ids.size && !webSearchState.baiduBlocked) {
      const html = await fetchWebHtml(`https://www.baidu.com/s?wd=${encodeURIComponent(q)}`);
      if (!html) webSearchState.baiduBlocked = true;
      else {
        pages.push(html);
        for (const id of extractQidianBookIds(html)) ids.add(id);
      }
      await sleep(800);
    }
    if (ids.size) break;
  }
  return { ids: [...ids].slice(0, 5), html: pages.join("\n") };
}

async function lookupByWebSearch(queryNames: string[], fetchedAt: number): Promise<BookMeta | null> {
  const names = expandNames(queryNames);
  const primary = names.find((name) => metaKey(name).length >= 4);
  if (!primary) return null;
  const { ids, html } = await searchOfficialBookIds(primary);
  for (const id of ids) {
    const info = await fetchBookInfo(id);
    if (!info?.bookName) continue;
    if (isWeakRecord(undefined, undefined, info.wordsCnt)) continue;
    if (bookMatchesQuery(names, info.bookName, info.authorName)) {
      return toBookMetaFromPage(id, info, fetchedAt);
    }
    if (nearbySupportsQuery(html, id, metaKey(primary))) {
      return toBookMetaFromPage(id, info, fetchedAt);
    }
  }
  return null;
}

export async function fetchQidianBookMeta(id: string, fetchedAt = Date.now()): Promise<BookMeta | null> {
  const info = await fetchBookInfo(id);
  if (!info) return null;
  if (isWeakRecord(undefined, undefined, info.wordsCnt)) return null;
  return toBookMetaFromPage(id, info, fetchedAt);
}

export async function lookupQidianMeta(names: string[], options?: { web?: boolean }): Promise<BookMeta> {
  const fetchedAt = Date.now();
  const queryNames = uniqueNames(names);
  const queries = searchQueries(queryNames);
  let sawSearchPage = false;
  let lastError: Error | null = null;

  for (const query of queries) {
    try {
      const html = await fetchSearchHtml(query);
      sawSearchPage = true;
      const match = pickBestMatch(parseQidianSearchHtml(html), queryNames);
      if (match) return toBookMeta(match, fetchedAt);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  if (options?.web !== false) {
    const webHit = await lookupByWebSearch(queryNames, fetchedAt);
    if (webHit) return webHit;
  }

  if (!sawSearchPage && lastError) throw lastError;
  return { status: "miss", fetchedAt };
}
