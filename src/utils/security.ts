// 前端資安防護工具：安全 URL 檢查與 CSRF Token 讀取（比照 Instagram / X 的 Double-Submit Cookie 模式）

const SAFE_DATA_IMAGE_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/

/**
 * 僅允許安全協定或站內相對路徑，阻擋 javascript:、data:text/html 等 XSS 向量
 */
export function safeMediaUrl(url?: string | null): string {
  const raw = String(url || '').trim()
  if (!raw) return ''
  if (SAFE_DATA_IMAGE_RE.test(raw)) return raw
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw
  if (raw.startsWith('./')) return raw
  try {
    const parsed = new URL(raw)
    if (parsed.protocol === 'https:') return parsed.href
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.href
    }
  } catch {
    return ''
  }
  return ''
}

/**
 * 從非 HttpOnly 的 CSRF Cookie 讀取防偽權杖（後端簽發 csrf_token 或 XSRF-TOKEN）
 * 注意：登入 Session Cookie 必須為 HttpOnly，前端 JS 永遠不可讀取 Session Token。
 */
export function readCsrfToken(): string {
  if (typeof document === 'undefined' || !document.cookie) return ''
  const names = ['csrf_token', 'XSRF-TOKEN', 'csrftoken']
  const pairs = document.cookie.split(';')
  for (const name of names) {
    for (const pair of pairs) {
      const idx = pair.indexOf('=')
      if (idx < 0) continue
      const k = pair.slice(0, idx).trim()
      if (k === name) {
        try {
          return decodeURIComponent(pair.slice(idx + 1).trim())
        } catch {
          return pair.slice(idx + 1).trim()
        }
      }
    }
  }
  return ''
}
