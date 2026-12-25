export function timeAgo(ts: number, now: number): string {
  const diff = Math.max(0, now - ts);
  const day = 86_400_000;
  if (diff < day) return "今天";
  const d = Math.floor(diff / day);
  if (d < 30) return `${d} 天前`;
  if (d < 365) return `${Math.floor(d / 30)} 個月前`;
  return `${Math.floor(d / 365)} 年前`;
}

export function dateStr(ts: number): string {
  return new Date(ts).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });
}

export function formatWordCount(novel: { wordCount?: number; wordCountLabel?: string }): string | null {
  if (novel.wordCountLabel) {
    return novel.wordCountLabel.replace(/万/g, "萬").replace(/(\d)(萬?字)$/, "$1 $2");
  }
  if (!novel.wordCount) return null;
  if (novel.wordCount >= 10_000) {
    const wan = novel.wordCount / 10_000;
    const digits = wan >= 100 ? 1 : 2;
    return `${Number(wan.toFixed(digits))} 萬字`;
  }
  return `${novel.wordCount.toLocaleString("zh-TW")} 字`;
}
