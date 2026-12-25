import { normalizeKey, toSimplified, toTraditional } from "./normalize";
import type { BookMeta } from "./types";

const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const PAGE_CONTEXT =
  /<script id="vite-plugin-ssr_pageContext" type="application\/json">([\s\S]*?)<\/script>/;

interface QidianRecord {
  bName?: string;
  bAuth?: string;
  cnt?: string;
  desc?: string;
  lastChapterName?: string;
  state?: string;
  bid?: number;
  recomendCnt?: number;
}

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

function metaKey(input: string): string {
  return normalizeKey(toSimplified(input));
}

function pickExactMatch(records: QidianRecord[], keys: Set<string>): QidianRecord | null {
  const hits = records.filter((r) => r.bName && keys.has(metaKey(r.bName)));
  if (!hits.length) return null;
  hits.sort((a, b) => (b.recomendCnt ?? 0) - (a.recomendCnt ?? 0) || (parseWordCount(b.cnt) ?? 0) - (parseWordCount(a.cnt) ?? 0));
  return hits[0];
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
        const records = parseQidianSearchHtml(html);
        if (records.length) return html;
        lastError = "qidian search returned no records";
        continue;
      }
      lastError = `qidian search ${res.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }
  throw new Error(lastError);
}

function nameParts(name: string): string[] {
  return name
    .split(/[-—–|/]/)
    .map((part) => part.trim())
    .filter((part) => metaKey(part).length >= 3);
}

export async function lookupQidianMeta(names: string[]): Promise<BookMeta> {
  const fetchedAt = Date.now();
  const variants = [...names, ...names.flatMap(nameParts)];
  const keys = new Set(variants.map(metaKey).filter((k) => k.length >= 2));
  const queries = [...new Set(variants.map((n) => toSimplified(n).trim()).filter(Boolean))];

  for (const query of queries) {
    const html = await fetchSearchHtml(query);
    const match = pickExactMatch(parseQidianSearchHtml(html), keys);
    if (match) return toBookMeta(match, fetchedAt);
  }

  return { status: "miss", fetchedAt };
}
