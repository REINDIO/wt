# WANTOO 我也要｜讓想做的事，開始發生

以 **Vue 3** + **TypeScript** + **Tailwind CSS v4** + **PWA（Progressive Web App）** 建置的純前端專案，支援在 **Android** 與 **iOS** 手機加入主畫面捷徑，以全螢幕獨立視窗模式開啟並支援離線瀏覽。

## 技術架構

- **前端框架**：Vue 3 (`<script setup lang="ts">`) + TypeScript + Vite 6
- **樣式系統**：Tailwind CSS v4 (`@tailwindcss/vite`)
- **手機捷徑與離線支援**：`vite-plugin-pwa`（Web App Manifest、Service Worker、iOS Apple Touch Icon、Android Maskable Icon 與長按快捷選單）
- **資料保存**：本機 `localStorage` 與 `IndexedDB`（`wantoo-media`），無內建假資料，待串接正式後端 API

## 本機開發與建置

```bash
# 安裝相依套件
npm install

# 啟動本機開發伺服器
npm run dev

# TypeScript 型別檢查
npm run typecheck

# 執行單元測試
npm test

# 建置正式版（輸出至 dist/）
npm run build

# 預覽正式版建置結果
npm run preview
```

## 專案結構（純前端）

- `index.html`：App 入口與 Android／iOS 捷徑設定標籤
- `public/`：PWA 與手機桌面捷徑圖示
- `src/`：Vue 3 + TypeScript 元件、頁面、型別定義、狀態管理與 Tailwind CSS v4 樣式
- `tests/`：核心規則單元測試
- `vite.config.ts` / `tsconfig.json`：Vite、PWA 與 TypeScript 設定
