import test from 'node:test'
import assert from 'node:assert/strict'
import { available, createPoll, settle, revoke, tags } from '../src/utils/rules.ts'
import { createEmptyState, normalizeTasksState } from '../src/data/defaults.ts'
import type { Task } from '../src/types/wantoo.ts'

const now = +new Date('2026-12-16T10:00')
const day = 86400000
const selfId = 'user-self'

function group(): Partial<Task> {
  return { owner: selfId, joined: true, type: 'group', people: 4 }
}

test('strict majority only after 24h, editable ballot, no automatic vote', () => {
  const t = group()
  createPoll(t, now, '', selfId)
  assert.ok(t.poll)
  assert.deepEqual(t.poll.votes, {})
  t.poll.votes = { me: true, a: true, b: true }
  settle(t, now + day - 1)
  assert.ok(t.poll.open)
  t.poll.votes.me = false
  settle(t, now + day)
  assert.match(t.poll.result || '', /未通過/)
})

test('new member excluded, departing voter removed', () => {
  const t = group()
  createPoll(t, now, '', selfId)
  assert.ok(t.poll)
  t.people = (t.people ?? 0) + 1
  assert.equal(t.poll.size, 4)
  t.poll.votes = { me: true, a: true, b: true }
  revoke(t.poll, 'a')
  assert.equal(t.poll.size, 3)
  assert.equal(Object.keys(t.poll.votes).length, 2)
  settle(t, now + day)
  assert.equal(t.status, '已結束')
})

test('missing evidence vs confirmed inactivity', () => {
  const t: Partial<Task> = { ...group(), owner: 'user-other', people: 2 }
  assert.equal(createPoll(t, now, '', selfId), false)
  t.ownerSeen = t.ownerMessage = new Date(now - 14 * day).toISOString()
  assert.ok(createPoll(t, now, '', selfId))
  assert.equal(t.poll?.size, 1)
})

test('date overlap and eligibility', () => {
  const t: Partial<Task> = {
    type: 'group',
    registrationStart: '2026-12-18',
    deadline: '2026-12-22',
  }
  const cases: [number, boolean][] = [
    [17, false],
    [20, true],
    [23, false],
  ]
  for (const [date, expected] of cases)
    assert.equal(available(t, { from: '2026-12-' + date }, now, selfId), expected)
  assert.ok(available(t, { from: '2026-12-16', to: '2026-12-20' }, now, selfId))
  for (const x of [
    { joined: true },
    { closed: true },
    { application: { status: 'pending' as const, answers: [] } },
    { owner: selfId },
  ])
    assert.equal(available(x, {}, now, selfId), false)
  assert.ok(available({}, {}, now, selfId))
  assert.deepEqual(tags(' #山,山，海'), ['山', '海'])
})

test('empty default state and repeat migration', () => {
  const empty = createEmptyState()
  assert.equal(empty.tasks.length, 0)
  assert.equal(empty.friends.length, 0)
  assert.equal(Object.keys(empty.messages).length, 0)

  empty.tasks.push({
    id: 1,
    type: 'coop',
    title: 'Legacy task',
    desc: 'Desc',
    place: 'Taipei',
    date: '2026-09-20',
    owner: 'user-other',
    people: 3,
    joined: true,
    status: '已完成',
    reflection: 'First reflection',
    public: false,
  })
  normalizeTasksState(empty)
  normalizeTasksState(empty)
  assert.equal(empty.tasks[0].type, 'group')
  assert.equal(empty.tasks[0].completions?.length, 1)
})
