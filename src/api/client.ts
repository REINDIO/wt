// 正式前端 API 客戶端（比照 Instagram / X 安全架構）：
// 1. 登入狀態完全依賴後端 HttpOnly + Secure + SameSite Cookie（前端不存任何 Token / 密碼雜湊 / 業務資料）
// 2. 所有寫入請求自動附加 X-Requested-With 與 X-CSRF-Token（Double-Submit Cookie 防 CSRF）
// 3. 收到 401 Unauthorized 立即清除記憶體內使用者狀態並退回登入頁

import { readCsrfToken } from '../utils/security.ts'
import type {
  AppState,
  ApplicationAnswer,
  AuthUser,
  CompletePersonalPayload,
  FriendAction,
  MediaItem,
  PublishTaskPayload,
  SavePersonalRecordPayload,
  SaveProfilePayload,
  SaveTaskResultPayload,
  Task,
  TaskStatusMode,
  UpdateTaskDetailsPayload,
  UserProfile,
} from '../types/wantoo.ts'

export class ApiRequestError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
  }
}

const API_BASE = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')

let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn
}

async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }

  const isMutation = method !== 'GET'
  if (isMutation) {
    headers['X-Requested-With'] = 'XMLHttpRequest'
    const csrf = readCsrfToken()
    if (csrf) {
      headers['X-CSRF-Token'] = csrf
    }
  }

  let payload: BodyInit | undefined
  if (body instanceof FormData) {
    payload = body
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: payload,
      credentials: 'include',
      cache: 'no-store',
    })
  } catch {
    throw new ApiRequestError(0, '無法連線至伺服器，請確認後端 API 服務已啟動。')
  }

  const contentType = res.headers.get('content-type') || ''
  const data = contentType.includes('application/json')
    ? ((await res.json().catch(() => ({}))) as Record<string, unknown>)
    : {}

  if (!res.ok) {
    if (res.status === 401 && unauthorizedHandler && !path.startsWith('/api/auth/')) {
      unauthorizedHandler()
    }
    const msg =
      typeof data.error === 'string' && data.error
        ? data.error
        : typeof data.message === 'string' && data.message
          ? data.message
          : `請求失敗（${res.status}）`
    throw new ApiRequestError(res.status, msg)
  }

  return data as T
}

export interface SessionPayload {
  user: AuthUser | null
  state?: AppState
}

export const wantooApi = {
  // ===== 認證（僅透過 HTTPS + HttpOnly Cookie，前端絕不存密碼雜湊或 Token） =====
  getSession: () => apiRequest<SessionPayload>('GET', '/api/auth/me'),

  register: (payload: { handle: string; email: string; password: string }) =>
    apiRequest<{ user: AuthUser; requiresVerification?: boolean }>('POST', '/api/auth/register', payload),

  login: (payload: { email: string; password: string }) =>
    apiRequest<{ user: AuthUser }>('POST', '/api/auth/login', payload),

  logout: () => apiRequest<{ ok: boolean }>('POST', '/api/auth/logout'),

  requestPasswordReset: (payload: { email: string }) =>
    apiRequest<{ ok: boolean }>('POST', '/api/auth/forgot-password', payload),

  // ===== 全站狀態同步（由後端依登入身分與隱私權限過濾回傳） =====
  fetchState: () => apiRequest<AppState>('GET', '/api/state'),

  // ===== 個人檔案 =====
  updateProfile: (payload: Omit<SaveProfilePayload, 'onSaved'>) =>
    apiRequest<{ profile: UserProfile }>('PATCH', '/api/me/profile', payload),

  // ===== 媒體上傳（伺服器驗證檔案與存取權限，不落地瀏覽器 IndexedDB） =====
  uploadMedia: (blob: Blob, filename: string, type: 'image' | 'video') => {
    const form = new FormData()
    form.append('file', blob, filename)
    form.append('type', type)
    return apiRequest<MediaItem>('POST', '/api/media', form)
  },

  // ===== 任務建立、編輯、狀態與收藏 =====
  createTask: (payload: PublishTaskPayload) =>
    apiRequest<{ task: Task }>('POST', '/api/tasks', payload),

  updateTaskDetails: (taskId: number, payload: UpdateTaskDetailsPayload) =>
    apiRequest<{ task: Task }>('PATCH', `/api/tasks/${taskId}`, payload),

  closeRegistration: (taskId: number, closed: boolean) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/close-registration`, { closed }),

  endTask: (taskId: number) => apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/end`),

  requestEndChange: (taskId: number, proposedEndAt: string) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/end-change`, {
      endAt: proposedEndAt,
    }),

  toggleSaveTask: (taskId: number, saved: boolean) =>
    apiRequest<{ savedTaskIds: number[] }>('PUT', `/api/me/saved-tasks/${taskId}`, { saved }),

  // ===== 報名、快照、申請編輯、撤銷與退出 =====
  joinTask: (taskId: number, payload?: { answers?: ApplicationAnswer[]; note?: string; agreedSnapshot?: boolean }) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/applications`, payload || {}),

  updatePendingApplication: (
    taskId: number,
    payload: { note: string; syncProfile: boolean },
  ) => apiRequest<{ task: Task }>('PATCH', `/api/tasks/${taskId}/applications/me`, payload),

  withdrawApplication: (taskId: number) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/applications/me/withdraw`),

  syncSnapshot: (taskId: number) =>
    apiRequest<{ task: Task }>('PATCH', `/api/tasks/${taskId}/applications/me/snapshot`, {
      agreedSnapshot: true,
    }),

  leaveTask: (taskId: number) => apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/leave`),

  // ===== 交流訊息、公告、個人完成與問答 =====
  sendMessage: (roomKey: string, payload: { text: string; media: MediaItem[] }) =>
    apiRequest<{ ok: boolean }>(
      'POST',
      `/api/threads/${encodeURIComponent(roomKey)}/messages`,
      payload,
    ),

  removeInboxItem: (taskId: number) =>
    apiRequest<{ ok: boolean }>('DELETE', `/api/me/inbox/${taskId}`),

  publishAnnouncement: (taskId: number, payload: { text: string; media: MediaItem[] }) =>
    apiRequest<{ ok: boolean }>('POST', `/api/tasks/${taskId}/announcements`, payload),

  completePersonalTask: (taskId: number, payload: CompletePersonalPayload) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/completions`, payload),

  askPersonalQuestion: (taskId: number, question: string) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/queries`, { question }),

  replyPersonalQuestion: (taskId: number, queryIndex: number, reply: string) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/queries/${queryIndex}/reply`, {
      reply,
    }),

  addPersonalFaq: (taskId: number, payload: { q: string; a: string }) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/faqs`, payload),

  // ===== 匿名投票與失聯提議 =====
  proposeTaskEnd: (taskId: number, proposedEndAt = '') =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/end-requests`, {
      endAt: proposedEndAt || undefined,
    }),

  castPollVote: (taskId: number, choice: boolean) =>
    apiRequest<{ task: Task }>('PUT', `/api/tasks/${taskId}/poll/ballot`, { choice }),

  // ===== 足跡心得與隱私 =====
  createReflection: (taskId: number, payload: SaveTaskResultPayload) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/reflections`, payload),

  updateReflection: (
    taskId: number,
    recordId: string,
    payload: SavePersonalRecordPayload,
  ) =>
    apiRequest<{ task: Task }>(
      'PATCH',
      `/api/tasks/${taskId}/reflections/${encodeURIComponent(recordId)}`,
      payload,
    ),

  setTaskVisibility: (taskId: number, isPublic: boolean) =>
    apiRequest<{ task: Task }>('PUT', `/api/me/tasks/${taskId}/visibility`, {
      public: isPublic,
    }),

  // ===== 好友 =====
  friendAction: (name: string, action: FriendAction) =>
    apiRequest<{ ok: boolean }>('POST', '/api/friends/action', { name, action }),

  setTaskStatus: (taskId: number, mode: TaskStatusMode) =>
    apiRequest<{ task: Task }>('POST', `/api/tasks/${taskId}/status`, { mode }),
}
