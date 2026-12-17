import { tags, available, ended, start, settle, revoke, createPoll } from '../utils/rules.ts'
import { reactive, ref, computed } from 'vue'
import { createEmptyState, normalizeTasksState } from '../data/defaults.ts'
import {
  ageOf,
  hasTaskActivity,
  isTaskFull,
  passwordHash,
  personalOpen,
  validBirth,
} from '../utils/helpers.ts'
import { restoreMedia } from '../utils/media.ts'
import type {
  AppPage,
  AppState,
  ApplicationAnswer,
  ApplicationSnapshot,
  AuthUser,
  CompletePersonalPayload,
  DateRange,
  ExploreFilter,
  FriendAction,
  FriendProfileTab,
  FriendsTab,
  MediaItem,
  ModalProps,
  ModalState,
  ModalType,
  ProfileJourneyEntry,
  ProfileTab,
  PublishTaskPayload,
  SavePersonalRecordPayload,
  SaveProfilePayload,
  SaveTaskResultPayload,
  Task,
  TaskJoinIssue,
  TaskStatusMode,
  UpdateTaskDetailsPayload,
} from '../types/wantoo.ts'

const AUTH_KEY = 'wantoo-accounts-v1'
const SESSION_KEY = 'wantoo-session'

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function loadInitialGlobalState(): AppState {
  const parsed = readJSON<Partial<AppState> | null>('wantoo-v1', null)
  if (parsed?.tasks && parsed?.friends && parsed?.messages) {
    return normalizeTasksState(parsed as AppState)
  }
  return createEmptyState()
}

// 建立全域單例狀態（讓所有頁面與彈窗元件共享響應式狀態）
const authUsers = ref<AuthUser[]>(readJSON<AuthUser[]>(AUTH_KEY, []))
const currentUser = ref<AuthUser | null>(
  authUsers.value.find((u) => u.id === sessionStorage.getItem(SESSION_KEY)) || null,
)

const state = reactive<AppState>(loadInitialGlobalState())

// UI 導覽與暫存狀態
const page = ref<AppPage>('explore')
const query = ref('')
const exploreFilter = ref<ExploreFilter>('all')
const cardIndex = ref(0)
const expandedTaskId = ref<number | null>(null)
const activeRoom = ref<string | null>(null)
const activeFriend = ref<string | null>(null)
const friendsTab = ref<FriendsTab>('messages')
const editingFriends = ref(false)
const viewingFriendName = ref<string | null>(null)
const friendProfileTab = ref<FriendProfileTab>('journeys')
const friendProfileReturnPage = ref<AppPage>('friends')
const visitorMode = ref(false)
const profileTab = ref<ProfileTab>('portfolio')
const profileFocusKey = ref<string | null>(null)
const journeyListScroll = ref(0)

// Toast 與 Modal 狀態
const toastMessage = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined

const modal = reactive<ModalState>({
  type: null,
  props: {},
})

const selfId = computed(() => currentUser.value?.id || '')
const selfName = computed(() => state.profile?.name || currentUser.value?.handle || '未命名')

function isSelf(idOrName?: string | null): boolean {
  if (!idOrName || !selfId.value) return false
  return idOrName === selfId.value
}

function showToast(msg: string): void {
  toastMessage.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastMessage.value = ''
  }, 3200)
}

function openModal(type: ModalType, props: ModalProps = {}): void {
  modal.type = type
  modal.props = props
}

function closeModal(): void {
  modal.type = null
  modal.props = {}
}

function saveAuth(): void {
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify(authUsers.value))
  } catch {
    showToast('無法儲存帳號資料。')
  }
}

function replaceState(nextState: AppState): void {
  const record = state as unknown as Record<string, unknown>
  Object.keys(record).forEach((k) => delete record[k])
  Object.assign(state, nextState)
}

function saveState(): boolean {
  try {
    const storageKey = currentUser.value ? 'wantoo-state-' + currentUser.value.id : 'wantoo-v1'
    localStorage.setItem(storageKey, JSON.stringify(state))
    return true
  } catch {
    showToast('瀏覽器無法儲存，目前操作僅保留至頁面關閉。')
    return false
  }
}

function accountsMap(): Record<string, string> {
  const map: Record<string, string> = {}
  for (const u of authUsers.value) {
    map[u.id] = u.handle
  }
  return map
}

function displayName(name: string): string {
  if (isSelf(name)) return selfName.value
  const user = authUsers.value.find((u) => u.id === name)
  return user ? user.handle : name
}

function taskActivityTime(t: Task): number {
  return Math.max(
    Number(t.activityAt) || 0,
    ...(state.messages['task-' + t.id] || []).map((m) => Date.parse(m.time || '') || 0),
    ...(t.feed || []).filter((f) => f.shared !== false).map((f) => Date.parse(f.time) || 0),
  )
}

function touchTaskActivity(t: Task): void {
  const sequence =
    Math.max(
      Number(state.activitySequence) || 0,
      ...state.tasks.map((x) => Number(x.activitySequence) || 0),
    ) + 1
  state.activitySequence = sequence
  t.activitySequence = sequence
  t.activityAt = Date.now()
}

function nav(targetPage: AppPage): void {
  if (targetPage === 'community') activeRoom.value = null
  if (targetPage !== page.value) {
    activeRoom.value = null
    activeFriend.value = null
    expandedTaskId.value = null
    profileFocusKey.value = null
    editingFriends.value = false
  }
  page.value = targetPage
  if (['explore', 'community', 'friends', 'profile'].includes(targetPage)) {
    try {
      history.replaceState(null, '', '#' + targetPage)
    } catch {
      // ignore
    }
  }
  window.scrollTo(0, 0)
}

function syncFromHash(): void {
  const hash = window.location.hash.replace(/^#/, '')
  if (hash === 'explore' || hash === 'community' || hash === 'friends' || hash === 'profile') {
    page.value = hash
  }
}

function loadUser(user: AuthUser): void {
  currentUser.value = user
  sessionStorage.setItem(SESSION_KEY, user.id)
  const loaded = readJSON<Partial<AppState> | null>('wantoo-state-' + user.id, null)
  const hydrated: AppState =
    loaded?.tasks && loaded?.friends && loaded?.messages
      ? (loaded as AppState)
      : createEmptyState()
  normalizeTasksState(hydrated)
  replaceState(hydrated)
  refresh()
  state.savedTaskIds ??= []
  visitorMode.value = false
  profileFocusKey.value = null
  activeRoom.value = null
  activeFriend.value = null
  exploreFilter.value = 'all'
  cardIndex.value = 0
  expandedTaskId.value = null
  void restoreMedia(state, showToast)
  syncFromHash()
  if (!['explore', 'community', 'friends', 'profile'].includes(page.value)) {
    page.value = 'explore'
  }
}

function signOut(): void {
  saveState()
  sessionStorage.removeItem(SESSION_KEY)
  currentUser.value = null
  closeModal()
  page.value = 'explore'
}

// ===== 認證相關操作 =====
async function registerAccount({
  handle,
  email,
  password,
}: {
  handle: string
  email: string
  password: string
}): Promise<void> {
  const cleanHandle = handle.trim().toLowerCase()
  const cleanEmail = email.trim().toLowerCase()
  if (!/^[a-z0-9_]{3,24}$/.test(cleanHandle)) {
    throw new Error('帳號格式不符。')
  }
  if (authUsers.value.some((u) => u.email === cleanEmail || u.handle === cleanHandle)) {
    throw new Error('信箱或帳號已使用。')
  }
  const salt = crypto.randomUUID()
  const user: AuthUser = {
    id: crypto.randomUUID(),
    email: cleanEmail,
    handle: cleanHandle,
    salt,
    hash: await passwordHash(password, salt),
    verified: true,
  }
  authUsers.value.push(user)
  saveAuth()
  loadUser(user)
}

async function loginAccount({
  email,
  password,
}: {
  email: string
  password: string
}): Promise<void> {
  const cleanEmail = email.trim().toLowerCase()
  const user = authUsers.value.find((u) => u.email === cleanEmail)
  if (!user || !user.salt || (await passwordHash(password, user.salt)) !== user.hash) {
    throw new Error('信箱或密碼不正確。')
  }
  loadUser(user)
}

function completeVerification(userId?: string): void {
  if (!userId) return
  const user = authUsers.value.find((u) => u.id === userId)
  if (!user) return
  user.verified = true
  saveAuth()
  closeModal()
  loadUser(user)
}

async function resetUserPassword({
  email,
  password,
}: {
  email: string
  password: string
}): Promise<boolean> {
  const cleanEmail = email.trim().toLowerCase()
  const user = authUsers.value.find((u) => u.email === cleanEmail)
  if (!user) {
    showToast('找不到此信箱帳號。')
    return false
  }
  user.salt = crypto.randomUUID()
  user.hash = await passwordHash(password, user.salt)
  saveAuth()
  closeModal()
  showToast('密碼已更新。')
  return true
}

// ===== 衍生計算屬性 =====
const isAuthenticated = computed(() => !!currentUser.value)
const isProfileComplete = computed(() => !!state.profile?.complete)
const isReady = computed(() => isAuthenticated.value && isProfileComplete.value)

const range = reactive<DateRange>({ from: '', to: '' })
const clock = ref(Date.now())

function refresh(): void {
  clock.value = Date.now()
  let dirty = false
  for (const t of state.tasks) {
    const prev: [string, boolean | undefined] = [t.status, t.poll?.open]
    settle(t, clock.value)
    if (prev[0] !== t.status || prev[1] !== t.poll?.open) dirty = true
  }
  if (dirty) saveState()
}

function propose(t: Task, end = ''): void {
  refresh()
  if (ended(t) || t.poll?.open) {
    showToast('已有投票或任務已結束')
    return
  }
  if (
    end &&
    (Date.parse(end) <= Date.now() ||
      [t.startAt, t.registrationStart, t.deadline].some(
        (x) => Date.parse(x || '') >= Date.parse(end),
      ))
  ) {
    showToast('請選擇晚於現在、開始與報名時間的日期')
    return
  }
  if (end && isSelf(t.owner) && (t.people <= 1 || Date.parse(end) >= Date.parse(t.endAt || '')))
    t.endAt = end
  else if (!createPoll(t, Date.now(), end, selfId.value)) {
    showToast('尚無足夠紀錄確認失聯 14 天，申請未公開')
    return
  }
  saveState()
  openTaskActivity('task-' + t.id)
}

function vote(t: Task, key: string, choice: boolean): void {
  refresh()
  const p = t.poll
  if (!p?.open || !t.joined || !p.eligible || p.revoked?.includes(key)) return
  p.votes[key] = choice
  saveState()
}

function canDelete(t?: Task | null): boolean {
  if (!t) return false
  return ended(t) || (!t.joined && t.application?.status !== 'pending')
}

function archive(t: Task): void {
  if (t.application) (t.history ??= []).push(t.application)
  t.removed = false
}

const filteredTasks = computed(() => {
  const q = query.value.trim().toLocaleLowerCase().replace(/^[#@]/, '')
  const map = accountsMap()
  const savedSet = new Set(state.savedTaskIds || [])
  const mode = exploreFilter.value

  return state.tasks.filter((t) => {
    if (!available(t, range, clock.value, selfId.value)) return false
    if (mode === 'saved') {
      if (!savedSet.has(t.id)) return false
    } else {
      if (mode === 'group' && t.type !== 'group') return false
      if (mode === 'personal' && t.type !== 'personal') return false
    }
    if (!q) return true
    return [t.id, t.title, t.desc, t.tags || '', displayName(t.owner), map[t.owner] || ''].some(
      (v) => String(v).toLocaleLowerCase().includes(q),
    )
  })
})

const matchedAccounts = computed(() => {
  const q = query.value.trim().toLowerCase().replace(/^@/, '')
  if (!q) return []
  const map = accountsMap()
  return Object.keys(map).filter(
    (id) =>
      displayName(id).toLowerCase().includes(q) ||
      map[id].toLowerCase().includes(q),
  )
})

const sortedActivityTasks = computed(() =>
  state.tasks
    .filter((t) => !t.removed && (hasTaskActivity(t) || t.participated || t.application))
    .sort(
      (a, b) =>
        (Number(b.activitySequence) || 0) - (Number(a.activitySequence) || 0) ||
        taskActivityTime(b) - taskActivityTime(a),
    ),
)

const hasUnreadTaskActivity = computed(() =>
  state.tasks.some((t) => hasTaskActivity(t) && t.activityUnread),
)

const acceptedFriends = computed(() => state.friends.filter((f) => f.state === 'friend'))

const friendRequests = computed(() =>
  state.friends
    .filter((f) => ['incoming', 'pending'].includes(f.state))
    .sort((a, b) => (Date.parse(b.requestedAt || '') || 0) - (Date.parse(a.requestedAt || '') || 0)),
)

const hasIncomingFriendRequest = computed(() => state.friends.some((f) => f.state === 'incoming'))

const profileEntries = computed(() => {
  const tasks = state.tasks.filter((t) => t.joined || t.participated)
  const journeys: ProfileJourneyEntry[] = []
  const privateEntries: ProfileJourneyEntry[] = []
  for (const t of tasks) {
    for (const r of t.completions || []) {
      const entry: ProfileJourneyEntry = {
        ...t,
        key: 'run:' + t.id + ':' + r.id,
        record: r,
        reflection: r.text || '完成了一次任務',
        resultMedia: r.media,
        public: r.public,
        date: (r.time || '').slice(0, 10),
      }
      entry.hiddenByTask = r.public && t.participationPublic === false
      ;(entry.hiddenByTask || !r.public ? privateEntries : journeys).push(entry)
    }
  }
  for (const list of [journeys, privateEntries])
    list.sort((a, b) => Date.parse(b.record.time) - Date.parse(a.record.time))
  return { tasks, journeys, privateEntries }
})

// ===== 業務邏輯方法 =====
function snapshotFor(task: Task): ApplicationSnapshot {
  const p = state.profile
  return {
    nickname: p?.name || currentUser.value?.handle || '未命名',
    handle: currentUser.value?.handle || '',
    avatar: p?.avatar || '',
    age: ageOf(p?.dob),
    regions: p?.regions || '',
    traits: [...(p?.traits || [])],
    bio: p?.bio || '',
    sex: task.genderRule ? p?.sex : undefined,
    sentAt: new Date().toISOString(),
  }
}

function previewMessage(key: string): string {
  const task = state.tasks.find((t) => 'task-' + t.id === key)
  if (task?.left && !task.application) return '已退出'
  if (task?.application?.status === 'withdrawn') return '已撤銷'
  if (task && !task.joined && task.application) {
    return task.application.status === 'pending' ? '申請已送出，等待審核' : '申請未通過'
  }
  if (task?.type === 'personal') {
    const f = task.feed?.at(-1)
    return f ? `${isSelf(f.name) ? '你' : displayName(f.name)}：${f.text}` : '尚無完成分享'
  }
  const m = (state.messages[key] || []).at(-1)
  return m
    ? `${isSelf(m.name) ? '你' : displayName(m.name)}：${m.text || (m.media?.length ? '照片／影片' : '')}`
    : '尚無訊息'
}

function openTaskActivity(key: string): void {
  const task = state.tasks.find((t) => 'task-' + t.id === key)
  if (task) {
    task.activityUnread = false
    saveState()
  }
  activeRoom.value = key
  if (page.value !== 'community') {
    page.value = 'community'
  }
}

function openAccountModal(name: string): void {
  openModal('account', { name })
}

function openFriendProfile(name: string, returnTo: AppPage | null = null): void {
  if (isSelf(name)) {
    visitorMode.value = false
    nav('profile')
    return
  }
  friendProfileReturnPage.value = returnTo || page.value
  viewingFriendName.value = name
  friendProfileTab.value = 'journeys'
  page.value = 'friendprofile'
  window.scrollTo(0, 0)
}

function openFriendChat(name: string): void {
  friendsTab.value = 'messages'
  activeFriend.value = name
  page.value = 'friends'
}

function finishJoin(task: Task): void {
  refresh()
  if (ended(task) || task.joined) return
  if (isTaskFull(task)) {
    showToast('任務人數已滿，無法加入。')
    return
  }
  task.participated = true
  task.participationPublic = task.participationPublic !== false
  task.removed = false
  if (task.left) {
    if (task.type === 'personal') task.feed = (task.frozen || []) as NonNullable<Task['feed']>
    else
      state.messages['task-' + task.id] = (task.frozen || []) as NonNullable<
        AppState['messages'][string]
      >
    task.left = false
    delete task.frozen
  }
  if (task.type === 'group') {
    const list = (state.messages['task-' + task.id] ??= [])
    list.push({
      welcome: true,
      name: selfId.value,
      text: '歡迎 ' + selfName.value + ' 加入任務',
      time: new Date().toISOString(),
    })
  }
  task.joined = true
  task.activityUnread = true
  touchTaskActivity(task)
  task.people++
  task.status = task.type === 'personal' ? '開放中' : '進行中'
  expandedTaskId.value = null
  saveState()
  showToast('已加入，可在任務交流區查看。')
}

function isTaskSaved(taskId: number): boolean {
  return Array.isArray(state.savedTaskIds) && state.savedTaskIds.includes(taskId)
}

function toggleSaveTask(taskId: number): void {
  state.savedTaskIds ??= []
  const idx = state.savedTaskIds.indexOf(taskId)
  if (idx >= 0) {
    state.savedTaskIds.splice(idx, 1)
    showToast('已從收藏移除。')
  } else {
    state.savedTaskIds.push(taskId)
    showToast('已加入收藏。')
  }
  saveState()
}

/**
 * 檢查探索頁任務的可報名限制，統一提供給卡片狀態標籤、CTA 按鈕與 joinTask 使用
 */
function getTaskJoinIssue(task?: Task | null): TaskJoinIssue | null {
  if (!task || task.joined || isSelf(task.owner)) return null
  if (Date.parse(start(task) || '') > Date.now())
    return { code: 'early', label: '尚未開放', toast: '報名尚未開始' }
  if (task.status === '已完成' || task.status === '已結束' || task.closed) {
    return { code: 'closed', label: '已結束', toast: '此任務已結束招募。' }
  }
  if (task.type === 'personal') {
    if (!personalOpen(task)) {
      return { code: 'notOpen', label: '非開放期間', toast: '目前非任務開放期間。' }
    }
    return null
  }
  if (isTaskFull(task)) {
    return { code: 'full', label: '已額滿', toast: '任務人數已滿，無法加入。' }
  }
  if (task.deadline && new Date() > new Date(task.deadline)) {
    return { code: 'expired', label: '報名已截止', toast: '報名已截止。' }
  }
  // 尚未補齊報名基本資料時，先保留進入報名流程的機會，於點擊時引導補齊
  if (!isProfileComplete.value) return null
  const age = ageOf(state.profile?.dob)
  if (
    (task.minAge && (age === null || age < Number(task.minAge))) ||
    (task.maxAge && (age === null || age > Number(task.maxAge)))
  ) {
    return { code: 'age', label: '年齡條件不符', toast: '目前不符合此任務的年齡條件。' }
  }
  if (task.genderRule && state.profile?.sex !== task.genderRule) {
    return { code: 'gender', label: '性別條件不符', toast: '目前不符合此任務的性別條件。' }
  }
  return null
}

function joinAfterDisclosure(taskId: number): void {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task || task.joined || task.status === '已完成' || task.status === '已結束' || task.closed)
    return
  if (isTaskFull(task)) {
    showToast('任務人數已滿。')
    return
  }
  if (task.type === 'personal') {
    if (!personalOpen(task)) {
      showToast('目前非任務開放期間。')
      return
    }
    delete task.application
    finishJoin(task)
    return
  }
  if (task.application?.status === 'pending') {
    openModal('pendingReview', { taskId })
    return
  }
  if (task.questions?.length) {
    openModal('questionnaire', { taskId, preview: false })
    return
  }
  if (task.reviewMode === 'review') {
    openModal('reviewApplication', { taskId })
    return
  }
  finishJoin(task)
}

function joinTask(taskId: number): void {
  if (!isAuthenticated.value) return
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task) return
  if (isSelf(task.owner)) {
    nav('community')
    openTaskActivity('task-' + task.id)
    return
  }
  if (task.joined) return
  if (task.type === 'personal' || task.application?.status === 'pending') {
    joinAfterDisclosure(taskId)
    return
  }
  if (task.status === '已完成' || task.status === '已結束' || task.closed) {
    showToast('此任務已結束招募。')
    return
  }
  if (isTaskFull(task)) {
    showToast('任務人數已滿，無法加入。')
    return
  }
  if (task.deadline && new Date() > new Date(task.deadline)) {
    showToast('報名已截止。')
    return
  }
  if (!isProfileComplete.value) {
    openModal('editProfile', {
      promptReason: '參加團體任務前，請先補齊基本資料，供產生報名快照與條件檢核。',
      onSaved: () => joinTask(taskId),
    })
    return
  }
  const issue = getTaskJoinIssue(task)
  if (issue) {
    showToast(issue.toast)
    return
  }
  openModal('confirmSnapshot', {
    taskId,
    onConfirmed: () => joinAfterDisclosure(taskId),
  })
}

function commitApplicationSnapshot(taskId: number, onConfirmed?: () => void): void {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task) return
  const snapshot = snapshotFor(task)
  task.snapshotHistory ??= []
  if (task.applicationSnapshot) {
    task.snapshotHistory.push(task.applicationSnapshot)
  }
  task.applicationSnapshot = structuredClone(snapshot)
  saveState()
  closeModal()
  onConfirmed?.()
}

function submitReviewApplication(taskId: number, note: string): void {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task) return
  archive(task)
  task.application = {
    status: 'pending',
    answers: note ? [{ question: '申請留言', answer: note }] : [],
  }
  task.activityUnread = true
  touchTaskActivity(task)
  saveState()
  closeModal()
  showToast('已送出申請，等待發布者審核。')
}

function submitQuestionnaire(taskId: number, answers: ApplicationAnswer[], skipped = false): void {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task) return
  const isPersonal = task.type === 'personal'
  if (isPersonal) {
    task.participationNotes = skipped ? [] : answers
    saveState()
    closeModal()
    finishJoin(task)
  } else {
    archive(task)
    task.application = { status: 'pending', answers }
    task.activityUnread = true
    touchTaskActivity(task)
    saveState()
    closeModal()
    showToast('問卷已送出，等待發起人審核。')
  }
}

function publishTask(formPayload: PublishTaskPayload): boolean {
  const isPersonal = formPayload.type === 'personal'
  const from = isPersonal ? formPayload.openFrom : formPayload.startAt
  const to = isPersonal ? formPayload.openUntil : formPayload.endAt

  if (!formPayload.title.trim() || !formPayload.desc.trim()) {
    showToast('請填寫名稱與內容。')
    return false
  }
  if (from && to && new Date(to) <= new Date(from)) {
    showToast('結束時間需晚於開始時間。')
    return false
  }
  if (isPersonal && !formPayload.condition?.trim()) {
    showToast('請填寫完成條件。')
    return false
  }
  if (tags(formPayload.tags).length > 3) {
    showToast('最多 3 個任務標籤')
    return false
  }
  const { deadline, registrationStart } = formPayload
  if (
    !isPersonal &&
    ((deadline && registrationStart && deadline <= registrationStart) ||
      (to && ((deadline && deadline > to) || (registrationStart && registrationStart >= to))))
  ) {
    showToast('請檢查報名起訖與活動結束時間。')
    return false
  }
  if (
    !isPersonal &&
    formPayload.minAge &&
    formPayload.maxAge &&
    Number(formPayload.minAge) > Number(formPayload.maxAge)
  ) {
    showToast('年齡上下限不正確。')
    return false
  }
  const capacity =
    !isPersonal && formPayload.capacity !== '' && formPayload.capacity !== null
      ? Number(formPayload.capacity)
      : null
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 10000)) {
    showToast('人數上限需為 1～10000。')
    return false
  }
  const questions =
    !isPersonal && formPayload.reviewMode === 'yes'
      ? formPayload.questions.map((q) => q.trim())
      : []
  if (
    !isPersonal &&
    formPayload.reviewMode === 'yes' &&
    (!questions.length || questions.some((q) => !q))
  ) {
    showToast('請填寫至少一個問題。')
    return false
  }

  const nextId = Math.max(1000, ...state.tasks.map((t) => t.id)) + 1
  const newTask: Task = {
    ...formPayload,
    id: nextId,
    title: formPayload.title.trim(),
    desc: formPayload.desc.trim(),
    publishedAt: new Date().toISOString(),
    date: from.slice(0, 10),
    capacity,
    media: [...(formPayload.media || [])],
    reviewMode: isPersonal ? 'no' : formPayload.reviewMode,
    questions,
    place: formPayload.locationMode === 'online' ? '線上' : formPayload.place?.trim() || '不限地點',
    owner: selfId.value,
    people: 1,
    joined: true,
    participated: true,
    participationPublic: true,
    status: isPersonal ? '開放中' : '招募中',
    completions: [],
    feed: [],
    queries: [],
    faq: [],
    icon: '',
  }

  settle(newTask, Date.now())
  state.tasks.unshift(newTask)
  touchTaskActivity(newTask)
  saveState()
  nav('community')
  activeRoom.value = 'task-' + newTask.id
  showToast('任務已發布！')
  return true
}

function sendMessage(roomKey: string, text: string, media: MediaItem[] = []): boolean {
  refresh()
  const target = state.tasks.find((t) => 'task-' + t.id === roomKey)
  if (target && (!target.joined || ended(target))) return false
  const cleanText = text.trim()
  if (!cleanText && !media.length) return false
  state.messages[roomKey] ??= []
  state.messages[roomKey].push({
    name: selfId.value,
    text: cleanText,
    media: [...media],
    time: new Date().toISOString(),
  })
  const task = state.tasks.find((t) => 'task-' + t.id === roomKey)
  if (task) touchTaskActivity(task)
  saveState()
  return true
}

function publishAnnouncement(taskId: number, text: string, media: MediaItem[] = []): boolean {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task || ended(task) || !isSelf(task.owner) || !task.joined) return false
  const cleanText = text.trim()
  if (!cleanText) {
    showToast('請填寫公告內容。')
    return false
  }
  task.feed ??= []
  task.feed.push({
    id: crypto.randomUUID(),
    kind: 'announcement',
    name: selfId.value,
    text: cleanText,
    media: [...media],
    time: new Date().toISOString(),
    shared: true,
  })
  touchTaskActivity(task)
  saveState()
  closeModal()
  showToast('公告已發佈。')
  return true
}

function completePersonalTask(
  taskId: number,
  { text, media, shared, isPublic }: CompletePersonalPayload,
): boolean {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task || !task.joined) return false
  if (!personalOpen(task)) {
    showToast('任務已截止，無法新增完成紀錄。')
    return false
  }
  const owner = isSelf(task.owner)
  const cleanText = text.trim()
  const finalShared = owner || !!shared
  const finalPublic = !!isPublic
  if ((finalShared || finalPublic) && !cleanText) {
    showToast('分享時請留下一句心得。')
    return false
  }
  const record = {
    id: crypto.randomUUID(),
    text: cleanText,
    media: [...(media || [])],
    shared: finalShared,
    public: finalPublic,
    time: new Date().toISOString(),
  }
  task.completions ??= []
  task.completions.push(record)
  if (finalShared) {
    task.feed ??= []
    task.feed.push({ ...record, name: selfId.value })
    touchTaskActivity(task)
  }
  delete task.execution
  task.participated = true
  saveState()
  closeModal()
  showToast('已完成這次任務！')
  return true
}

function askPersonalQuestion(taskId: number, questionText: string): void {
  const task = state.tasks.find((t) => t.id === taskId)
  const clean = questionText.trim()
  if (!task || ended(task) || !clean) return
  task.queries ??= []
  task.queries.push({ text: clean, time: new Date().toISOString(), reply: '' })
  saveState()
}

function replyPersonalQuestion(taskId: number, qIndex: number, replyText: string): void {
  const task = state.tasks.find((t) => t.id === taskId)
  const clean = replyText.trim()
  if (ended(task) || !task?.queries?.[qIndex] || !clean) return
  task.queries[qIndex].reply = clean
  saveState()
}

function addPersonalFaq(taskId: number, q: string, a: string): void {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task || ended(task) || !q.trim() || !a.trim()) return
  task.faq ??= []
  task.faq.push({ q: q.trim(), a: a.trim() })
  saveState()
  showToast('已公開常見問答。')
}

function leaveTask(taskId: number): void {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task || isSelf(task.owner)) return
  refresh()
  if (!task.joined || ended(task)) return
  if (task.poll?.eligible) revoke(task.poll, 'me')
  task.left = true
  task.frozen = JSON.parse(
    JSON.stringify(
      task.type === 'personal' ? task.feed || [] : state.messages['task-' + task.id] || [],
    ),
  ) as NonNullable<Task['frozen']>
  task.joined = false
  task.participated = true
  task.people = Math.max(0, task.people - 1)
  delete task.application
  saveState()
  closeModal()
  nav('community')
  showToast('已退出任務。')
}

function saveProfile({
  name,
  regions,
  sex,
  dob,
  confirmDob,
  bio,
  traits = [],
  avatar,
  onSaved,
}: SaveProfilePayload): boolean {
  const existing = state.profile
  const cleanName = name.trim()
  const cleanRegions = regions.trim()
  const finalDob = existing?.dob || dob

  if (!cleanName || !cleanRegions || !sex) {
    showToast('請填寫暱稱、活動地區與生理性別。')
    return false
  }
  if (!existing?.dob && (!validBirth(finalDob) || !confirmDob)) {
    showToast('請填寫有效出生日期並確認。')
    return false
  }

  const wasComplete = !!existing?.complete
  state.profile = {
    ...existing,
    name: cleanName,
    regions: cleanRegions,
    sex,
    dob: finalDob,
    complete: true,
    bio: bio.trim(),
    traits,
    avatar,
  }
  saveState()
  closeModal()
  if (!wasComplete) {
    visitorMode.value = false
    if (typeof onSaved === 'function') {
      onSaved()
      showToast('個人檔案已儲存，已接續任務流程。')
      return true
    }
    if (!['explore', 'community', 'friends', 'profile'].includes(page.value)) {
      nav('explore')
    }
  } else if (typeof onSaved === 'function') {
    onSaved()
  }
  showToast('個人檔案已儲存。')
  return true
}

/**
 * 房主編輯任務基本內容（名稱、簡介、地點、人數上限或個人任務完成條件）
 */
function updateTaskDetails(
  taskId: number,
  { title, desc, place, capacity, condition }: UpdateTaskDetailsPayload,
): boolean {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task || !isSelf(task.owner)) return false
  const cleanTitle = String(title || '').trim()
  const cleanDesc = String(desc || '').trim()
  if (!cleanTitle || !cleanDesc) {
    showToast('請填寫任務名稱與內容。')
    return false
  }
  if (task.type === 'personal' && !String(condition || '').trim()) {
    showToast('個人任務請填寫完成條件。')
    return false
  }
  if (task.type !== 'personal') {
    if (capacity !== '' && capacity !== null && capacity !== undefined) {
      const num = Number(capacity)
      const minAllowed = Math.max(1, Number(task.people) || 1)
      if (!Number.isInteger(num) || num < minAllowed || num > 10000) {
        showToast(`人數上限需介於目前人數 (${minAllowed}) 與 10000 之間。`)
        return false
      }
      task.capacity = num
    } else {
      task.capacity = null
    }
  }
  task.title = cleanTitle
  task.desc = cleanDesc
  task.place = String(place || '').trim() || task.place || '不限地點'
  if (task.type === 'personal') {
    task.condition = String(condition || '').trim()
  }
  touchTaskActivity(task)
  saveState()
  closeModal()
  showToast('任務資訊已更新。')
  return true
}

/**
 * 房主切換任務招募／結案狀態（'completed' | 'closed' | 'open'）
 */
function setTaskStatus(taskId: number, mode: TaskStatusMode): boolean {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task || !isSelf(task.owner)) return false
  if (ended(task)) return false
  if (mode === 'completed' && task.type === 'group') {
    propose(task)
    return true
  }
  if (mode === 'completed') task.status = '已結束'
  else task.closed = mode === 'closed'
  touchTaskActivity(task)
  saveState()
  return true
}

function saveTaskResult(
  taskId: number,
  { reflection, media, isPublic }: SaveTaskResultPayload,
): boolean {
  const task = state.tasks.find((t) => t.id === taskId)
  const clean = reflection.trim()
  if (!task || !clean) {
    showToast('請先寫下一點成果與心得。')
    return false
  }
  task.completions ??= []
  task.completions.push({
    id: crypto.randomUUID(),
    text: clean,
    media: [...(media || [])],
    public: !!isPublic,
    time: new Date().toISOString(),
  })
  task.participated = true
  saveState()
  closeModal()
  showToast('成果已儲存。')
  return true
}

function savePersonalRecord(
  taskId: number,
  recordId: string,
  { text, media, isPublic }: SavePersonalRecordPayload,
): boolean {
  const task = state.tasks.find((t) => t.id === taskId)
  const record = task?.completions?.find((r) => r.id === recordId)
  if (!task || !record) return false
  const clean = text.trim()
  if ((record.shared || isPublic) && !clean) {
    showToast('公開或已分享的紀錄需要心得。')
    return false
  }
  record.text = clean
  record.public = !!isPublic
  record.media = [...(media || [])]
  const feedEntry = task.feed?.find((f) => f.id === record.id)
  if (feedEntry && !ended(task)) {
    feedEntry.text = clean
    feedEntry.media = record.media
  }
  saveState()
  closeModal()
  profileFocusKey.value = null
  showToast('紀錄已更新。')
  return true
}

function toggleTaskParticipationPublic(taskId: number, nextValue?: boolean): void {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task) return
  task.participationPublic =
    typeof nextValue === 'boolean' ? nextValue : task.participationPublic === false
  saveState()
  if (!task.participationPublic) {
    showToast('已隱藏任務，任務數已更新。')
  }
}

function handleFriendAction(name: string, action: FriendAction): void {
  const person = state.friends.find((f) => f.name === name)
  if (!person) return
  if (action === 'request') {
    if (person.state === 'incoming') {
      person.state = 'friend'
    } else if (person.state === 'none') {
      person.requestedAt = new Date().toISOString()
      person.state = 'pending'
    }
  } else if (action === 'accept' && person.state === 'incoming') {
    person.state = 'friend'
  } else if (action === 'decline' && person.state === 'incoming') {
    person.state = 'none'
  } else if (action === 'cancel' && person.state === 'pending') {
    person.state = 'none'
  } else if (action === 'remove' && person.state === 'friend') {
    person.state = 'none'
    delete person.requestedAt
    if (activeFriend.value === name) activeFriend.value = null
    showToast('已刪除好友。')
  }
  saveState()
}

// 初始化：若已有有效 session 立刻載入使用者狀態，並監聽 hash 切換
if (currentUser.value) {
  loadUser(currentUser.value)
} else {
  void restoreMedia(state, showToast)
  syncFromHash()
}

window.addEventListener('hashchange', () => {
  if (isAuthenticated.value) syncFromHash()
})

refresh()
const ticker = setInterval(refresh, 30000)
window.addEventListener('focus', refresh)
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    clearInterval(ticker)
    window.removeEventListener('focus', refresh)
  })

export function useAppStore() {
  return {
    tags,
    ended,
    range,
    clock,
    propose,
    vote,
    canDelete,
    saveState,
    refresh,
    state,
    authUsers,
    currentUser,
    selfId,
    selfName,
    isSelf,
    isAuthenticated,
    isProfileComplete,
    isReady,
    page,
    query,
    exploreFilter,
    cardIndex,
    expandedTaskId,
    activeRoom,
    activeFriend,
    friendsTab,
    editingFriends,
    viewingFriendName,
    friendProfileTab,
    friendProfileReturnPage,
    visitorMode,
    profileTab,
    profileFocusKey,
    journeyListScroll,
    toastMessage,
    modal,
    filteredTasks,
    matchedAccounts,
    sortedActivityTasks,
    hasUnreadTaskActivity,
    acceptedFriends,
    friendRequests,
    hasIncomingFriendRequest,
    profileEntries,
    accountsMap,
    displayName,
    previewMessage,
    snapshotFor,
    showToast,
    openModal,
    closeModal,
    nav,
    registerAccount,
    loginAccount,
    completeVerification,
    resetUserPassword,
    signOut,
    openTaskActivity,
    openAccountModal,
    openFriendProfile,
    openFriendChat,
    isTaskSaved,
    toggleSaveTask,
    getTaskJoinIssue,
    joinTask,
    joinAfterDisclosure,
    commitApplicationSnapshot,
    submitReviewApplication,
    submitQuestionnaire,
    publishTask,
    sendMessage,
    publishAnnouncement,
    completePersonalTask,
    askPersonalQuestion,
    replyPersonalQuestion,
    addPersonalFaq,
    leaveTask,
    saveProfile,
    updateTaskDetails,
    setTaskStatus,
    saveTaskResult,
    savePersonalRecord,
    toggleTaskParticipationPublic,
    handleFriendAction,
  }
}
