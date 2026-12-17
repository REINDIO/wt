// 媒體前處理與安全上傳（不在瀏覽器 IndexedDB 保存檔案，統一上傳至後端物件儲存）
import { wantooApi } from '../api/client.ts'
import { safeMediaUrl } from './security.ts'
import type { MediaItem } from '../types/wantoo.ts'

export function resolveMediaSrc(media?: MediaItem | null): string {
  if (!media) return ''
  return safeMediaUrl(media.src)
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

  return wantooApi.uploadMedia(blob, file.name, isVideo ? 'video' : 'image')
}
