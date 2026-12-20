import fs from "node:fs";

const data = JSON.parse(fs.readFileSync("data/novels.json", "utf8"));
const ageDays = (Date.now() - data.updatedAt) / 86_400_000;

console.log(
  `posts=${data.postCount} novels=${data.novels.length} updatedAt=${new Date(data.updatedAt).toISOString()} ageDays=${ageDays.toFixed(2)}`,
);

if (!data.postCount || !data.novels.length) {
  throw new Error("crawl produced empty ranking data");
}
if (ageDays > 3) {
  throw new Error("newest post is older than 3 days; crawl may have failed");
}
