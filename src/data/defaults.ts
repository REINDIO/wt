// WANTOO 前端空白初始狀態與資料格式標準化（不含任何預設假資料）
import type { AppState } from '../types/wantoo.ts'

export const TASK_TYPES: Record<string, string> = {
  group: '團體',
  personal: '個人',
}

export function createEmptyState(): AppState {
  return {
    tasks: [],
    friends: [],
    messages: {},
    savedTaskIds: [],
  }
}

/**
 * 統一任務欄位格式，確保升級舊資料不遺失
 */
export function normalizeTasksState(state: AppState): AppState {
  state.tasks ??= []
  state.friends ??= []
  state.messages ??= {}
  state.savedTaskIds ??= []

  state.tasks.forEach((t) => {
    if (t.type === 'activity' || t.type === 'coop') {
      t.type = 'group'
    }
    if (t.type === 'group' && t.closed && t.status === '已結束') t.status = '進行中'
    if (t.type === 'group' && t.reflection && !t.legacyConverted) {
      ;(t.completions ??= []).push({
        id: 'legacy-' + t.id,
        text: t.reflection,
        media: t.resultMedia || [],
        time: t.date + 'T12:00:00',
        public: !!t.public,
      })
      t.legacyConverted = true
    }
    if (t.type === 'personal') {
      t.completions ??= []
      t.feed ??= []
      t.queries ??= []
      t.faq ??= []
      if (t.reflection && !t.legacyConverted) {
        t.completions.unshift({
          id: 'legacy-' + t.id,
          text: t.reflection,
          media: t.resultMedia || [],
          time: t.date + 'T12:00:00',
          public: !!t.public,
          shared: false,
        })
        t.legacyConverted = true
      }
      t.status = t.status === '已結束' ? '已結束' : '開放中'
    }
  })

  return state
}
