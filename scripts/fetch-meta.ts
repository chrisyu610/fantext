import fs from "node:fs";
import path from "node:path";
import { extractName, parseTitle } from "../lib/extract";
import { lookupOfficialMeta } from "../lib/official-meta";
import type { BookMeta, Novel } from "../lib/types";

interface Dataset {
  novels: Novel[];
}

interface MetaDataset {
  updatedAt: number;
  books: Record<string, BookMeta>;
}

const DATA_DIR = path.join(process.cwd(), "data");
const META_PATH = path.join(DATA_DIR, "book-meta.json");
const CONCURRENCY = Number(process.env.META_CONCURRENCY ?? 2);
const LIMIT = Number(process.env.LIMIT ?? 0);
const FRESH = process.env.FRESH === "1";
const OK_TTL = 20 * 60 * 60 * 1000;

function loadMeta(): MetaDataset {
  if (!fs.existsSync(META_PATH)) return { updatedAt: 0, books: {} };
  return JSON.parse(fs.readFileSync(META_PATH, "utf8")) as MetaDataset;
}

function isFresh(meta: BookMeta | undefined): boolean {
  if (!meta || FRESH || meta.status === "miss") return false;
  return Date.now() - meta.fetchedAt < OK_TTL;
}

async function mapPool<T>(items: T[], concurrency: number, worker: (item: T, index: number) => Promise<void>) {
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => run()));
}

async function main() {
  const novels = (JSON.parse(fs.readFileSync(path.join(DATA_DIR, "novels.json"), "utf8")) as Dataset).novels;
  const ranked = [...novels].sort((a, b) => b.posts.length - a.posts.length);
  const targets = LIMIT > 0 ? ranked.slice(0, LIMIT) : ranked;
  const meta = loadMeta();
  let fetched = 0;
  let hits = 0;
  let misses = 0;
  let skipped = 0;

  await mapPool(targets, CONCURRENCY, async (novel, index) => {
    if (isFresh(meta.books[novel.id])) {
      skipped++;
      if (meta.books[novel.id]?.status === "ok") hits++;
      else misses++;
      return;
    }
    try {
      const extraNames = novel.posts
        .map((post) => {
          const parsed = parseTitle(post.title);
          if (!parsed) return null;
          if (parsed.tag === "實況") {
            const body = parsed.body.replace(/\s+\d+\s*[章回卷集話].*$/, "").replace(/\s*[\d]+$/, "").trim();
            if (body.length >= 2 && body.length <= 26) return body;
          }
          return extractName(parsed.tag, parsed.body);
        })
        .filter((name): name is string => Boolean(name));
      let progress = 0;
      for (const post of novel.posts) {
        const labeled = post.title.match(/(\d{2,5})\s*[章回]/);
        const attached = post.title.match(/[^\d\s](\d{3,5})\s*$/);
        const attachedNum = Number(attached?.[1] ?? 0);
        const n = Number(labeled?.[1] ?? (attachedNum >= 1900 && attachedNum <= 2100 ? 0 : attachedNum));
        if (n > progress) progress = n;
      }
      const result = await lookupOfficialMeta([novel.name, ...novel.aliases, ...extraNames], progress);
      meta.books[novel.id] = result;
      fetched++;
      if (result.status === "ok") hits++;
      else misses++;
      const label =
        result.status === "ok"
          ? `${result.source ?? ""} ${result.wordCountLabel ?? ""} ${result.latestChapter ?? ""}`.trim()
          : "miss";
      console.log(`[${index + 1}/${targets.length}] ${novel.name} -> ${label}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[${index + 1}/${targets.length}] ${novel.name} failed: ${message}`);
      if (!meta.books[novel.id]) misses++;
    }
    if (fetched > 0 && fetched % 25 === 0) {
      meta.updatedAt = Date.now();
      fs.writeFileSync(META_PATH, JSON.stringify(meta));
    }
    await new Promise((r) => setTimeout(r, 250));
  });

  meta.updatedAt = Date.now();
  fs.writeFileSync(META_PATH, JSON.stringify(meta));
  console.log(`book meta: fetched=${fetched} skipped=${skipped} hits=${hits} misses=${misses} total=${targets.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
