// 共用輔助函式：日期驗證、密碼雜湊與任務狀態判斷
import type { ProfileJourneyEntry, ProfileTaskEntry, Task } from '../types/wantoo.ts'

export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function ageOf(dob?: string | null, now = new Date()): number | null {
  const [y, m, d] = String(dob || '')
    .split('-')
    .map(Number)
  if (!y || !m || !d) return null
  return (
    now.getFullYear() -
    y -
    (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? 1 : 0)
  )
}

export function validBirth(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value <= '1899-12-31' || value > today()) {
    return false
  }
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

export async function passwordHash(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bytes = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    key,
    256,
  )
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('')
}

export function personalOpen(task?: Task | null, now = new Date()): boolean {
  if (
    !task ||
    (!task.joined && task.closed) ||
    task.status === '已結束' ||
    task.status === '已完成'
  ) {
    return false
  }
  return (
    (!task.openFrom || now >= new Date(task.openFrom)) &&
    (!task.openUntil || now <= new Date(task.openUntil))
  )
}

export function isTaskFull(task: Task): boolean {
  return task.type !== 'personal' && !!task.capacity && task.people >= task.capacity
}

export function hasTaskActivity(task: Task): boolean {
  return (
    task.joined ||
    (!!task.application?.status && ['pending', 'declined'].includes(task.application.status))
  )
}

export function isRecordEntry(
  entry?: Partial<ProfileJourneyEntry> | Partial<ProfileTaskEntry> | null,
): boolean {
  return Boolean(
    (entry && 'record' in entry && entry.record) || entry?.key?.startsWith('result:'),
  )
}

export function formatShortTime(iso?: string): string {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString('zh-TW', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

/**
 * 統一格式化任務費用標籤（compact 用於探索頁徽章，detailed 用於任務規格明細）
 */
export function feeTag(task?: Task | null, detailed = false): string {
  if (!task || task.type === 'personal') {
    return task?.estimatedCost ? `預估 ${task.estimatedCost}` : '自主體驗'
  }
  const base =
    task.feeKind === 'fixed'
      ? `NT$ ${task.feeAmount ?? 0}`
      : task.feeKind === 'split'
        ? detailed
          ? '實際費用均攤'
          : '費用均攤'
        : '免費'
  return detailed && task.feeNote ? `${base} ${task.feeNote}` : base
}

/**
 * 統一格式化任務加入／審核方式標籤
 */
export function reviewTag(task?: Task | null): string {
  if (!task || task.type === 'personal') return '自由加入'
  if (task.reviewMode === 'yes') return '問卷審核'
  if (task.reviewMode === 'review') return '發布者審核'
  return '直接加入'
}
