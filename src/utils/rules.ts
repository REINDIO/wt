import type { DateRange, Task, TaskPoll } from '../types/wantoo.ts'

export const tags = (s?: string | null): string[] => [
  ...new Set(
    String(s || '')
      .split(/[,，#]+/)
      .map((v) => v.trim())
      .filter(Boolean),
  ),
]

export const ended = (t?: Partial<Pick<Task, 'status'>> | null): boolean =>
  ['已完成', '已結束'].includes(t?.status ?? '')

export const finish = (t: Partial<Task>): string | undefined =>
  t.type === 'personal' ? t.openUntil : t.endAt

export const start = (t: Partial<Task>): string | undefined =>
  t.type === 'personal' ? t.openFrom : t.registrationStart

export const limit = (t: Partial<Task>): number =>
  Math.min(
    ...[finish(t), t.type === 'group' ? t.deadline : undefined]
      .filter((v): v is string => Boolean(v))
      .map((v) => Date.parse(v)),
  )

export function available(
  t: Partial<Task>,
  range: Partial<DateRange>,
  now: number,
  currentUserId = '',
): boolean {
  if (
    t.joined ||
    (currentUserId !== '' && t.owner === currentUserId) ||
    t.application?.status === 'pending' ||
    ended(t) ||
    t.closed ||
    limit(t) <= now
  )
    return false
  const from = Date.parse(start(t) || t.publishedAt || '') || 0
  if (!range.from) return from <= now
  const until = new Date((range.to || range.from) + 'T00:00')
  until.setDate(until.getDate() + 1)
  return from < +until && limit(t) > +new Date(range.from + 'T00:00')
}

export function createPoll(
  t: Partial<Task>,
  now: number,
  end = '',
  currentUserId = '',
): boolean {
  const member = currentUserId !== '' ? t.owner !== currentUserId : false
  if (t.poll?.open || ended(t) || !t.joined) return false
  if (member) {
    const last = [t.ownerSeen, t.ownerMessage].map((v) => Date.parse(v || ''))
    if (end || !last.every((d) => d <= now - 14 * 86400000)) return false
  }
  if (t.poll) (t.pastPolls ??= []).push(t.poll)
  t.poll = {
    open: true,
    end,
    expires: now + 86400000,
    size: Math.max(1, (t.people ?? 1) - Number(member)),
    votes: {},
    eligible: true,
  }
  return true
}

export function revoke(p: TaskPoll | undefined, key: string): void {
  if (!p?.open || p.revoked?.includes(key)) return
  ;(p.revoked ??= []).push(key)
  if (key === 'me') p.eligible = false
  delete p.votes[key]
  p.size--
  if (!p.size) {
    p.open = false
    p.result = '已取消'
  }
}

export function settle(t: Partial<Task>, now: number): void {
  const p = t.poll
  const due = Date.parse(finish(t) || '')
  if (p?.open && now >= p.expires && !(due <= p.expires)) {
    p.open = false
    const yes = Object.values(p.votes).filter(Boolean).length
    const passed = yes > p.size / 2
    p.result = (passed ? '通過' : '未通過') + ' · 同意 ' + yes + ' / ' + p.size + ' 人'
    if (passed) {
      if (p.end) t.endAt = p.end
      else t.status = '已結束'
    }
  }
  if (Date.parse(finish(t) || '') <= now) t.status = '已結束'
  if (ended(t) && p?.open) {
    p.open = false
    p.result = '任務已到期'
  }
  if (ended(t) && t.application?.status === 'pending') t.application.status = 'expired'
}
