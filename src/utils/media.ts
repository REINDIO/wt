import { reactive } from 'vue'
import type { MediaItem } from '../types/wantoo.ts'

// 響應式本機媒體 URL 快取：IndexedDB 載入完成後元件會自動更新影像
export const mediaUrls = reactive<Record<string, string>>({})

let mediaDBPromise: Promise<IDBDatabase> | undefined

function mediaDB(): Promise<IDBDatabase> {
  if (!mediaDBPromise) {
    mediaDBPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('wantoo-media', 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('files')) {
          req.result.createObjectStore('files')
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return mediaDBPromise
}

export async function putMedia(
  blob: Blob,
  name: string,
  type: 'image' | 'video',
): Promise<MediaItem> {
  const db = await mediaDB()
  const id = 'media-' + Date.now() + '-' + Math.random().toString(36).slice(2)
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite')
    tx.objectStore('files').put(blob, id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
  mediaUrls[id] = URL.createObjectURL(blob)
  return { id, name, type }
}

export function resolveMediaSrc(media?: MediaItem | null): string {
  if (!media) return ''
  return media.src || (media.id ? mediaUrls[media.id] : '') || ''
}

export async function restoreMedia(
  stateObj: unknown,
  onError?: (msg: string) => void,
): Promise<void> {
  const refs = new Set<string>()
  function scan(obj: unknown): void {
    if (!obj || typeof obj !== 'object') return
    const rec = obj as Record<string, unknown>
    if (typeof rec.id === 'string' && rec.id.startsWith('media-')) {
      refs.add(rec.id)
    }
    Object.values(rec).forEach((v) => {
      if (v && typeof v === 'object') scan(v)
    })
  }
  scan(stateObj)
  if (!refs.size) return
  try {
    const db = await mediaDB()
    await Promise.all(
      [...refs].map(
        (id) =>
          new Promise<void>((resolve) => {
            if (mediaUrls[id]) {
              resolve()
              return
            }
            const request = db.transaction('files').objectStore('files').get(id)
            request.onsuccess = () => {
              if (request.result instanceof Blob) {
                mediaUrls[id] = URL.createObjectURL(request.result)
              }
              resolve()
            }
            request.onerror = () => resolve()
          }),
      ),
    )
  } catch {
    onError?.('此瀏覽器無法讀取本機影像。')
  }
}

export async function prepareMedia(file: File): Promise<MediaItem> {
  const imageTypes = ['image/jpeg', 'image/png', 'image/webp']
  const videoTypes = ['video/mp4', 'video/webm']
  if (!imageTypes.includes(file.type) && !videoTypes.includes(file.type)) {
    throw new Error('請選擇 JPG、PNG、WebP、MP4 或 WebM。')
  }
  const isVideo = videoTypes.includes(file.type)
  if (file.size > (isVideo ? 20 : 10) * 1024 * 1024) {
    throw new Error(isVideo ? '單支影片上限 20 MB。' : '單張照片上限 10 MB。')
  }

  let blob: Blob = file
  if (!isVideo) {
    const bitmap = await createImageBitmap(file)
    const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * ratio)
    canvas.height = Math.round(bitmap.height * ratio)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      throw new Error('照片處理失敗。')
    }
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const converted = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85),
    )
    if (!converted) throw new Error('照片處理失敗。')
    blob = converted
  }

  return putMedia(blob, file.name, isVideo ? 'video' : 'image')
}
