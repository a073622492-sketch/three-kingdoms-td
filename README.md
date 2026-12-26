# 《三國守城錄：墨卷群雄》

單機免安裝、水墨古風三國塔防遊戲！收錄 **48 位 Q 版三國名將**、**19 種敵軍與專屬騎赤兔馬呂布 BOSS**、**5 張手繪封面**、**四段難度波數**、**陣營與組合羈絆**、**三大全軍錦囊**與**雙軌古風音效**。

## 快速啟動（瀏覽器試玩）
在此資料夾啟動任意靜態伺服器後開啟 `index.html`：
```bash
python3 -m http.server 8080
```
然後開啟 `http://localhost:8080`。

## 打包 Windows 免安裝 `.exe`
1. 將本專案推到 GitHub 倉庫。
2. 到倉庫的 **Actions** 頁籤 → **Build Windows Portable EXE**。
3. 執行完成後在 **Artifacts** 下載 `Three-Kingdoms-TD-Windows-EXE`，解壓即可雙擊免安裝執行！

*(若本機已有 Node.js，也可直接執行 `npm install && npm run dist:win`。)*

## 熱插拔擴充說明
- **新增關卡地圖**：
  1. 將新地圖圖片放進 `assets/maps/<map_id>.webp`（或 `.jpg` / `.png`）
  2. 新增 `src/maps/<map_id>.js` 定義 `paths` 與 `slots` 比例座標（`0..1`）
  3. 在 `src/maps/index.js` 加入或改為 `unlocked: true` 即可自動出現在「關卡選擇」！
- **替換真實配樂／武將語音**：
  放進 `assets/audio/`（遊戲啟動時會自動偵測並優先播放）：
  - `bgm_title.mp3`（主畫面背景音樂）
  - `bgm_battle.mp3`（戰場背景音樂）
  - `bgm_boss.mp3`（BOSS 波背景音樂）
  - `voice_<武將id>.mp3`（例：`voice_guan_yu.mp3`、`voice_lu_bu.mp3`）
