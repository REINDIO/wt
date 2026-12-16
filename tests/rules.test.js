import test from 'node:test'
import assert from 'node:assert/strict'
import { available, createPoll, settle, revoke, tags } from '../src/utils/rules.js'
import { createSeedState, normalizeTasksState } from '../src/data/seed.js'
const now = +new Date('2026-12-16T10:00')
const day = 86400000
function group() {
  return { owner: '林以安', joined: true, type: 'group', people: 4 }
}
test('strict majority only after 24h, editable ballot, no automatic vote', () => {
  const t = group()
  createPoll(t, now)
  assert.deepEqual(t.poll.votes, {})
  t.poll.votes = { me: true, a: true, b: true }
  settle(t, now + day - 1)
  assert.ok(t.poll.open)
  t.poll.votes.me = false
  settle(t, now + day)
  assert.match(t.poll.result, /未通過/)
})
test('new member excluded, departing voter removed', () => {
  const t = group()
  createPoll(t, now)
  t.people++
  assert.equal(t.poll.size, 4)
  t.poll.votes = { me: true, a: true, b: true }
  revoke(t.poll, 'a')
  assert.equal(t.poll.size, 3)
  assert.equal(Object.keys(t.poll.votes).length, 2)
  settle(t, now + day)
  assert.equal(t.status, '已結束')
})
test('missing evidence vs confirmed inactivity', () => {
  const t = { ...group(), owner: 'A', people: 2 }
  assert.equal(createPoll(t, now), false)
  t.ownerSeen = t.ownerMessage = new Date(now - 14 * day).toISOString()
  assert.ok(createPoll(t, now))
  assert.equal(t.poll.size, 1)
})
test('date overlap and eligibility', () => {
  const t = { type: 'group', registrationStart: '2026-12-18', deadline: '2026-12-22' }
  for (const [date, expected] of [
    [17, false],
    [20, true],
    [23, false],
  ])
    assert.equal(available(t, { from: '2026-12-' + date }, now), expected)
  assert.ok(available(t, { from: '2026-12-16', to: '2026-12-20' }, now))
  for (const x of [
    { joined: true },
    { closed: true },
    { application: { status: 'pending' } },
    { owner: '林以安' },
  ])
    assert.equal(available(x, {}, now), false)
  assert.ok(available({}, {}, now))
  assert.deepEqual(tags(' #山,山，海'), ['山', '海'])
})
test('repeat migration', () => {
  const d = createSeedState()
  normalizeTasksState(d)
  assert.equal(d.tasks.find((x) => x.id === 1006).completions.length, 1)
})
