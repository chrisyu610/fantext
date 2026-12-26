export interface Post {
  aid: string;
  title: string;
  author: string;
  push: number;
  comments: number;
  ts: number;
}

export interface NovelPost {
  aid: string;
  tag: string;
  title: string;
  author: string;
  push: number;
  comments: number;
  ts: number;
}

export interface Novel {
  id: string;
  name: string;
  aliases: string[];
  posts: NovelPost[];
  firstTs: number;
  lastTs: number;
  hasTxt: boolean;
  wordCount?: number;
  wordCountLabel?: string;
  synopsis?: string;
  latestChapter?: string;
  author?: string;
  serialStatus?: string;
  metaSource?: string;
  metaUrl?: string;
}

export interface BookMeta {
  status: "ok" | "miss";
  fetchedAt: number;
  source?: "qidian" | "fanqie" | "zongheng";
  sourceId?: string;
  sourceUrl?: string;
  matchedName?: string;
  author?: string;
  wordCount?: number;
  wordCountLabel?: string;
  synopsis?: string;
  latestChapter?: string;
  serialStatus?: string;
}

export interface RankedNovel extends Novel {
  score: number;
  postCount: number;
  pushTotal: number;
  commentTotal: number;
  recommendCount: number;
}

export type Period = "7d" | "30d" | "90d" | "all";

export type Board = "heat" | "recommend" | "discuss";
