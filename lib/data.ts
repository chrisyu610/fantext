import fs from "node:fs";
import path from "node:path";
import { normalizeKey } from "./normalize";
import {
  getNovel as findNovel,
  getRanking as rankCatalog,
  searchNovels as searchCatalog,
  type Catalog,
} from "./rank";
import type { Board, BookMeta, Novel, Period, RankedNovel } from "./types";

export { BOARDS, PERIODS, pttUrl } from "./rank";
export type { Catalog } from "./rank";

interface Dataset {
  updatedAt: number;
  generatedAt: number;
  postCount: number;
  novels: Novel[];
}

interface MetaDataset {
  updatedAt: number;
  books: Record<string, BookMeta>;
}

const LIBRARY_DIR = path.join(process.cwd(), "library");

let cache: Dataset | null = null;
function dataset(): Dataset {
  if (!cache) {
    cache = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "novels.json"), "utf8")) as Dataset;
  }
  return cache;
}

let metaCache: MetaDataset | null = null;
function bookMeta(): MetaDataset {
  if (!metaCache) {
    const file = path.join(process.cwd(), "data", "book-meta.json");
    metaCache = fs.existsSync(file)
      ? (JSON.parse(fs.readFileSync(file, "utf8")) as MetaDataset)
      : { updatedAt: 0, books: {} };
  }
  return metaCache;
}

function libraryFiles(): Map<string, string> {
  const map = new Map<string, string>();
  if (!fs.existsSync(LIBRARY_DIR)) return map;
  for (const f of fs.readdirSync(LIBRARY_DIR)) {
    if (!f.toLowerCase().endsWith(".txt")) continue;
    map.set(normalizeKey(f.replace(/\.txt$/i, "")), f);
  }
  return map;
}

function withLibraryFlags(novels: Novel[]): Novel[] {
  const lib = libraryFiles();
  const meta = bookMeta().books;
  return novels.map((n) => {
    const info = meta[n.id];
    const ok = info?.status === "ok" ? info : null;
    return {
      ...n,
      hasTxt: [n.name, ...n.aliases].some((x) => lib.has(normalizeKey(x))),
      wordCount: ok?.wordCount,
      wordCountLabel: ok?.wordCountLabel,
      synopsis: ok?.synopsis,
      latestChapter: ok?.latestChapter,
      author: ok?.author,
      serialStatus: ok?.serialStatus,
      metaSource:
        ok?.source === "qidian"
          ? "起點中文網"
          : ok?.source === "fanqie"
            ? "番茄小說"
            : ok?.source === "zongheng"
              ? "縱橫中文網"
              : undefined,
      metaUrl: ok?.sourceUrl,
    };
  });
}

export function getCatalog(): Catalog {
  const d = dataset();
  return {
    updatedAt: d.updatedAt,
    generatedAt: d.generatedAt,
    rankedAt: Date.now(),
    postCount: d.postCount,
    novels: withLibraryFlags(d.novels),
  };
}

export function datasetInfo() {
  const d = dataset();
  return { updatedAt: d.updatedAt, generatedAt: d.generatedAt, postCount: d.postCount, novelCount: d.novels.length };
}

export function findLibraryFile(novel: Novel): string | null {
  const lib = libraryFiles();
  for (const name of [novel.name, ...novel.aliases]) {
    const f = lib.get(normalizeKey(name));
    if (f) return path.join(LIBRARY_DIR, f);
  }
  return null;
}

export function getRanking(period: Period, board: Board = "heat"): RankedNovel[] {
  return rankCatalog(getCatalog(), period, board);
}

export function getNovel(rawId: string): RankedNovel | null {
  return findNovel(getCatalog(), rawId);
}

export function searchNovels(query: string): RankedNovel[] {
  return searchCatalog(getCatalog(), query);
}

export function listNovelIds(): string[] {
  return dataset().novels.map((n) => n.id);
}
