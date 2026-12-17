# WANTOO 我也要｜讓想做的事，開始發生

以 **Vue 3** + **TypeScript** + **Tailwind CSS v4** + **PWA（Progressive Web App）** 建置的純前端專案，採比照大型社群平台（Instagram / X）的前端零落地安全架構。

## 前端資安架構

- **零敏感資料落地瀏覽器**：不使用 `localStorage`、`sessionStorage` 或 `IndexedDB` 保存帳號、Token、聊天訊息、任務或媒體檔案；所有業務狀態僅存在記憶體，重整後向後端 `/api/auth/me` 重新驗證。
- **HttpOnly Cookie 工作階段**：所有 API 請求均使用 `credentials: 'include'`，登入憑證完全由後端以 `HttpOnly; Secure; SameSite=Lax` Cookie 管理，前端 JS 不可讀取。
- **CSRF 防護（Double-Submit Cookie）**：所有寫入請求（`POST`/`PUT`/`PATCH`/`DELETE`）自動附帶 `X-Requested-With: XMLHttpRequest` 與從非 HttpOnly Cookie（`csrf_token` / `XSRF-TOKEN`）讀取的 `X-CSRF-Token` 標頭。
- **零前端密碼雜湊與零前端權限裁決**：密碼僅透過 HTTPS 送交後端進行 Argon2id／bcrypt／PBKDF2 雜湊；401 未授權自動清空記憶體狀態並登出。
- **XSS 與內容安全防護**：[index.html](./index.html) 設定 Content Security Policy（CSP）與 `strict-origin-when-cross-origin` Referrer Policy，所有動態圖片／媒體 URL 皆經 [src/utils/security.ts](./src/utils/security.ts) 白名單協定過濾。

> 後端伺服器部署時請搭配設定 HTTP 安全標頭：`Strict-Transport-Security`、`X-Content-Type-Options: nosniff`、`Content-Security-Policy: frame-ancestors 'none'`。

## 本機開發與建置

```bash
# 安裝相依套件
npm install

# 啟動本機開發伺服器（可透過 VITE_API_BASE_URL 指定後端 API 位址）
npm run dev

# TypeScript 型別檢查
npm run typecheck

# 執行單元測試
npm test

# 建置正式版（輸出至 dist/）
npm run build
```

## 專案結構（純前端）

- `index.html`：App 入口、CSP／Referrer 安全標籤與 PWA 捷徑設定
- `public/`：PWA 與手機桌面捷徑圖示
- `src/api/client.ts`：統一安全 API 客戶端（HttpOnly Cookie、CSRF、401 攔截）
- `src/utils/security.ts`：安全 URL 過濾與 CSRF Cookie 讀取
- `src/`：Vue 3 + TypeScript 元件、頁面、型別定義、記憶體狀態管理與規則輔助
- `tests/`：核心規則單元測試
