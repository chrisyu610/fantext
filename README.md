# 玄幻書庫

統計 PTT CFantasy（玄幻小說板）的推薦、實況與討論文章，依討論熱度排出小說排行榜，支援關鍵字搜尋與全本 TXT 下載。

## 功能

- **排行榜**：本週 / 本月 / 近三月 / 全部，區間以當天往回計算。熱度 = 各篇文章（推薦 ×3、討論 ×2、實況 ×1）以推文與回應數加權後加總。嘗毒等負面標籤不計入。對得上正版平台的書會顯示目前字數。
- **關鍵字搜尋**：先搜排行榜內的書（繁簡通用），再即時搜尋看板文章標題，涵蓋尚未進榜的新書。
- **單書頁**：點進書名後可看作品簡介與最新章節名稱。字數、簡介與最新章節取自起點、番茄、縱橫等正版平台公開書目，僅供對照。書名有標點、別名、錯字或板上註記時，會先搜尋再核對官方書頁，不要求與板上寫法完全一致。
- **全本 TXT 下載**：把已取得授權的檔案放進 `library/`（檔名為書名，如 `仙人消失之後.txt`），比對成功的書就會出現下載按鈕。本站不爬取或存放未經授權的小說全文。

## 執行

線上版：https://chrisyu610.github.io/fantext/

```bash
npm install
npm run dev        # http://localhost:4860
```

GitHub Pages 為靜態網站：排行榜、關鍵字搜尋與各書頁可直接使用。看板即時搜尋會改連到 pttweb；本機的 Python 執行與 TXT API 下載只在 `npm run dev` 可用。

GitHub Actions 每天台北時間 02:00 會自動爬文、更新排行榜與書目字數／簡介／最新章節，並重新部署。台北時間 04:00 會再跑一次書目更新。也可以在 Actions 頁手動執行 `Daily crawl rankings` 或 `Daily refresh book metadata`。

## 更新資料

```bash
npm run crawl                 # 預設抓最近 400 頁（約 1 萬篇），再重建排行榜資料與書目資訊
PAGES=800 npm run crawl       # 抓更久遠的文章
npm run build-data            # 只用現有 data/posts.json 重建 data/novels.json
npm run fetch-meta            # 更新各書字數、簡介與最新章節
```

資料來源為 PTT 網頁鏡像 pttweb.cc（ptt.cc 本站有 Cloudflare 驗證）。書名由文章標題擷取：`lib/extract.ts`；彙整與合併：`lib/aggregate.ts`。書目比對會清理標點與板上註記後搜尋起點、番茄、縱橫等正版平台；站內搜尋找不到時，再搜尋公開網頁中的官方書頁連結，並以官方書頁核對後才寫入。不採用盜版站資料。
