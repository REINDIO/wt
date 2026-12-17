// 全域前端響應式狀態（僅保存於記憶體，不寫入 localStorage / sessionStorage / IndexedDB）
// 所有認證與業務資料一律透過 wantooApi 經 HTTPS + HttpOnly Cookie + CSRF 與後端同步

import { reactive, ref, computed } from 'vue'
import { wantooApi, setUnauthorizedHandler } from '../api/client.ts'
import { createEmptyState, normalizeTasksState } from '../data/defaults.ts'
import {
  ageOf,
  hasTaskActivity,
  isTaskFull,
  personalOpen,
  validBirth,
} from '../utils/helpers.ts'
import { tags, available, ended, start } from '../utils/rules.ts'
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

// 僅保存在記憶體中的狀態（重新整理時向後端 /api/auth/me 驗證 HttpOnly Cookie）
const currentUser = ref<AuthUser | null>(null)
const sessionLoading = ref(true)
const state = reactive<AppState>(createEmptyState())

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

function replaceState(nextState: AppState): void {
  const record = state as unknown as Record<string, unknown>
  Object.keys(record).forEach((k) => delete record[k])
  Object.assign(state, normalizeTasksState(nextState))
}

function clearInMemorySession(): void {
  currentUser.value = null
  replaceState(createEmptyState())
  visitorMode.value = false
  profileFocusKey.value = null
  activeRoom.value = null
  activeFriend.value = null
  exploreFilter.value = 'all'
  cardIndex.value = 0
  expandedTaskId.value = null
  closeModal()
  page.value = 'explore'
}

function handleApiError(err: unknown, fallback = '操作失敗，請稍後再試。'): void {
  showToast(err instanceof Error && err.message ? err.message : fallback)
}

function accountsMap(): Record<string, string> {
  const map: Record<string, string> = { ...(state.accounts || {}) }
  if (currentUser.value) {
    map[currentUser.value.id] = currentUser.value.handle
  }
  return map
}

function displayName(name: string): string {
  if (isSelf(name)) return selfName.value
  return state.accounts?.[name] || name
}

function taskActivityTime(t: Task): number {
  return Math.max(
    Number(t.activityAt) || 0,
    ...(state.messages['task-' + t.id] || []).map((m) => Date.parse(m.time || '') || 0),
    ...(t.feed || []).filter((f) => f.shared !== false).map((f) => Date.parse(f.time) || 0),
  )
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

async function syncStateFromServer(): Promise<void> {
  if (!currentUser.value) return
  const next = await wantooApi.fetchState()
  replaceState(next)
  clock.value = Date.now()
}

async function bootstrapSession(): Promise<void> {
  sessionLoading.value = true
  try {
    const res = await wantooApi.getSession()
    if (res.user) {
      currentUser.value = res.user
      if (res.state) {
        replaceState(res.state)
      } else {
        await syncStateFromServer()
      }
      syncFromHash()
    } else {
      clearInMemorySession()
    }
  } catch {
    // 尚未連線至後端或未登入時維持乾淨空狀態
    clearInMemorySession()
  } finally {
    sessionLoading.value = false
  }
}

async function signOut(): Promise<void> {
  try {
    await wantooApi.logout()
  } catch {
    // 即使離線也立即清除本機記憶體狀態
  } finally {
    clearInMemorySession()
  }
}

// ===== 認證相關操作（完全交由後端驗證與簽發 HttpOnly Cookie） =====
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
  const res = await wantooApi.register({
    handle: cleanHandle,
    email: cleanEmail,
    password,
  })
  if (res.requiresVerification) {
    openModal('verify', { userId: res.user.id })
    return
  }
  currentUser.value = res.user
  await syncStateFromServer()
  syncFromHash()
}

async function loginAccount({
  email,
  password,
}: {
  email: string
  password: string
}): Promise<void> {
  const res = await wantooApi.login({
    email: email.trim().toLowerCase(),
    password,
  })
  currentUser.value = res.user
  await syncStateFromServer()
  syncFromHash()
}

async function requestPasswordReset(email: string): Promise<boolean> {
  const cleanEmail = email.trim().toLowerCase()
  if (!cleanEmail) {
    showToast('請輸入電子信箱。')
    return false
  }
  try {
    await wantooApi.requestPasswordReset({ email: cleanEmail })
    closeModal()
    showToast('若該信箱已註冊，我們已寄送重設密碼連結。')
    return true
  } catch (err) {
    handleApiError(err, '無法送出重設密碼請求。')
    return false
  }
}

// ===== 衍生計算屬性 =====
const isAuthenticated = computed(() => !!currentUser.value)
const isProfileComplete = computed(() => !!state.profile?.complete)
const isReady = computed(() => isAuthenticated.value && isProfileComplete.value)

const range = reactive<DateRange>({ from: '', to: '' })
const clock = ref(Date.now())

async function refresh(): Promise<void> {
  clock.value = Date.now()
  if (!currentUser.value) return
  try {
    await syncStateFromServer()
  } catch {
    // 背景輪詢失敗時靜默略過，避免打擾操作
  }
}

async function propose(t: Task, end = ''): Promise<void> {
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
  try {
    if (end && isSelf(t.owner)) {
      await wantooApi.requestEndChange(t.id, end)
    } else {
      await wantooApi.proposeTaskEnd(t.id, end)
    }
    await syncStateFromServer()
    openTaskActivity('task-' + t.id)
  } catch (err) {
    handleApiError(err)
  }
}

async function vote(t: Task, _key: string, choice: boolean): Promise<void> {
  try {
    await wantooApi.castPollVote(t.id, choice)
    await syncStateFromServer()
  } catch (err) {
    handleApiError(err)
  }
}

function canDelete(t?: Task | null): boolean {
  if (!t) return false
  return ended(t) || (!t.joined && t.application?.status !== 'pending')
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
    (id) => displayName(id).toLowerCase().includes(q) || map[id].toLowerCase().includes(q),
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

// ===== 業務邏輯方法（全部委派給後端 API 驗證並儲存） =====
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

function isTaskSaved(taskId: number): boolean {
  return Array.isArray(state.savedTaskIds) && state.savedTaskIds.includes(taskId)
}

async function toggleSaveTask(taskId: number): Promise<void> {
  const currentlySaved = isTaskSaved(taskId)
  try {
    const res = await wantooApi.toggleSaveTask(taskId, !currentlySaved)
    state.savedTaskIds = res.savedTaskIds
    showToast(currentlySaved ? '已從收藏移除。' : '已加入收藏。')
  } catch (err) {
    handleApiError(err)
  }
}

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

async function joinAfterDisclosure(taskId: number): Promise<void> {
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task || task.joined || task.status === '已完成' || task.status === '已結束' || task.closed)
    return
  if (task.application?.status === 'pending') {
    openModal('pendingReview', { taskId })
    return
  }
  if (task.type !== 'personal' && task.questions?.length) {
    openModal('questionnaire', { taskId, preview: false })
    return
  }
  if (task.type !== 'personal' && task.reviewMode === 'review') {
    openModal('reviewApplication', { taskId })
    return
  }
  try {
    await wantooApi.joinTask(taskId, { agreedSnapshot: true })
    await syncStateFromServer()
    expandedTaskId.value = null
    showToast('已加入，可在任務交流區查看。')
  } catch (err) {
    handleApiError(err)
  }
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
    void joinAfterDisclosure(taskId)
    return
  }
  const issue = getTaskJoinIssue(task)
  if (issue) {
    showToast(issue.toast)
    return
  }
  if (!isProfileComplete.value) {
    openModal('editProfile', {
      promptReason: '參加團體任務前，請先補齊基本資料，供產生報名快照與條件檢核。',
      onSaved: () => joinTask(taskId),
    })
    return
  }
  openModal('confirmSnapshot', {
    taskId,
    onConfirmed: () => {
      void joinAfterDisclosure(taskId)
    },
  })
}

async function commitApplicationSnapshot(taskId: number, onConfirmed?: () => void): Promise<void> {
  try {
    await wantooApi.syncSnapshot(taskId)
    await syncStateFromServer()
    closeModal()
    onConfirmed?.()
  } catch (err) {
    handleApiError(err)
  }
}

async function submitReviewApplication(taskId: number, note: string): Promise<void> {
  try {
    await wantooApi.joinTask(taskId, { note, agreedSnapshot: true })
    await syncStateFromServer()
    closeModal()
    showToast('已送出申請，等待發布者審核。')
  } catch (err) {
    handleApiError(err)
  }
}

async function submitQuestionnaire(
  taskId: number,
  answers: ApplicationAnswer[],
  skipped = false,
): Promise<void> {
  try {
    await wantooApi.joinTask(taskId, {
      answers: skipped ? [] : answers,
      agreedSnapshot: true,
    })
    await syncStateFromServer()
    closeModal()
    showToast('申請已送出。')
  } catch (err) {
    handleApiError(err)
  }
}

async function updatePendingApplication(
  taskId: number,
  note: string,
  syncProfile: boolean,
): Promise<boolean> {
  try {
    await wantooApi.updatePendingApplication(taskId, {
      note: note.trim(),
      syncProfile,
    })
    await syncStateFromServer()
    showToast('申請已更新。')
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function withdrawApplication(taskId: number): Promise<boolean> {
  try {
    await wantooApi.withdrawApplication(taskId)
    await syncStateFromServer()
    closeModal()
    showToast('已撤銷申請。')
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function removeInboxItems(keys: string[]): Promise<boolean> {
  const ids = keys
    .map((k) => Number(k.replace(/^task-/, '')))
    .filter((id) => Number.isInteger(id) && id > 0)
  if (!ids.length) return false
  try {
    await Promise.all(ids.map((id) => wantooApi.removeInboxItem(id)))
    await syncStateFromServer()
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function publishTask(formPayload: PublishTaskPayload): Promise<boolean> {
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

  try {
    const res = await wantooApi.createTask(formPayload)
    await syncStateFromServer()
    nav('community')
    activeRoom.value = 'task-' + res.task.id
    showToast('任務已發布！')
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function sendMessage(
  roomKey: string,
  text: string,
  media: MediaItem[] = [],
): Promise<boolean> {
  const cleanText = text.trim()
  if (!cleanText && !media.length) return false
  try {
    await wantooApi.sendMessage(roomKey, { text: cleanText, media: [...media] })
    await syncStateFromServer()
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function publishAnnouncement(
  taskId: number,
  text: string,
  media: MediaItem[] = [],
): Promise<boolean> {
  const cleanText = text.trim()
  if (!cleanText) {
    showToast('請填寫公告內容。')
    return false
  }
  try {
    await wantooApi.publishAnnouncement(taskId, { text: cleanText, media: [...media] })
    await syncStateFromServer()
    closeModal()
    showToast('公告已發佈。')
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function completePersonalTask(
  taskId: number,
  payload: CompletePersonalPayload,
): Promise<boolean> {
  const cleanText = payload.text.trim()
  if ((payload.shared || payload.isPublic) && !cleanText) {
    showToast('分享時請留下一句心得。')
    return false
  }
  try {
    await wantooApi.completePersonalTask(taskId, { ...payload, text: cleanText })
    await syncStateFromServer()
    closeModal()
    showToast('已完成這次任務！')
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function askPersonalQuestion(taskId: number, questionText: string): Promise<void> {
  const clean = questionText.trim()
  if (!clean) return
  try {
    await wantooApi.askPersonalQuestion(taskId, clean)
    await syncStateFromServer()
  } catch (err) {
    handleApiError(err)
  }
}

async function replyPersonalQuestion(
  taskId: number,
  qIndex: number,
  replyText: string,
): Promise<void> {
  const clean = replyText.trim()
  if (!clean) return
  try {
    await wantooApi.replyPersonalQuestion(taskId, qIndex, clean)
    await syncStateFromServer()
  } catch (err) {
    handleApiError(err)
  }
}

async function addPersonalFaq(taskId: number, q: string, a: string): Promise<void> {
  if (!q.trim() || !a.trim()) return
  try {
    await wantooApi.addPersonalFaq(taskId, { q: q.trim(), a: a.trim() })
    await syncStateFromServer()
    showToast('已公開常見問答。')
  } catch (err) {
    handleApiError(err)
  }
}

async function leaveTask(taskId: number): Promise<void> {
  try {
    await wantooApi.leaveTask(taskId)
    await syncStateFromServer()
    closeModal()
    nav('community')
    showToast('已退出任務。')
  } catch (err) {
    handleApiError(err)
  }
}

async function saveProfile({
  name,
  regions,
  sex,
  dob,
  confirmDob,
  bio,
  traits = [],
  avatar,
  onSaved,
}: SaveProfilePayload): Promise<boolean> {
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

  try {
    const res = await wantooApi.updateProfile({
      name: cleanName,
      regions: cleanRegions,
      sex,
      dob: finalDob,
      confirmDob,
      bio: bio.trim(),
      traits,
      avatar,
    })
    state.profile = res.profile
    closeModal()
    if (typeof onSaved === 'function') {
      onSaved()
    }
    showToast('個人檔案已儲存。')
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function updateTaskDetails(
  taskId: number,
  payload: UpdateTaskDetailsPayload,
): Promise<boolean> {
  if (!String(payload.title || '').trim() || !String(payload.desc || '').trim()) {
    showToast('請填寫任務名稱與內容。')
    return false
  }
  try {
    await wantooApi.updateTaskDetails(taskId, payload)
    await syncStateFromServer()
    closeModal()
    showToast('任務資訊已更新。')
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function setTaskStatus(taskId: number, mode: TaskStatusMode): Promise<boolean> {
  const task = state.tasks.find((t) => t.id === taskId)
  if (mode === 'completed' && task?.type === 'group') {
    await propose(task)
    return true
  }
  try {
    if (mode === 'completed') {
      await wantooApi.endTask(taskId)
    } else {
      await wantooApi.closeRegistration(taskId, mode === 'closed')
    }
    await syncStateFromServer()
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function saveTaskResult(taskId: number, payload: SaveTaskResultPayload): Promise<boolean> {
  const clean = payload.reflection.trim()
  if (!clean) {
    showToast('請先寫下一點成果與心得。')
    return false
  }
  try {
    await wantooApi.createReflection(taskId, { ...payload, reflection: clean })
    await syncStateFromServer()
    closeModal()
    showToast('成果已儲存。')
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function savePersonalRecord(
  taskId: number,
  recordId: string,
  payload: SavePersonalRecordPayload,
): Promise<boolean> {
  const clean = payload.text.trim()
  if (payload.isPublic && !clean) {
    showToast('公開紀錄需要填寫心得。')
    return false
  }
  try {
    await wantooApi.updateReflection(taskId, recordId, { ...payload, text: clean })
    await syncStateFromServer()
    closeModal()
    profileFocusKey.value = null
    showToast('紀錄已更新。')
    return true
  } catch (err) {
    handleApiError(err)
    return false
  }
}

async function toggleTaskParticipationPublic(taskId: number, nextValue?: boolean): Promise<void> {
  const task = state.tasks.find((t) => t.id === taskId)
  const target = typeof nextValue === 'boolean' ? nextValue : task?.participationPublic === false
  try {
    await wantooApi.setTaskVisibility(taskId, target)
    await syncStateFromServer()
    if (!target) {
      showToast('已隱藏任務，任務數已更新。')
    }
  } catch (err) {
    handleApiError(err)
  }
}

async function handleFriendAction(name: string, action: FriendAction): Promise<void> {
  try {
    await wantooApi.friendAction(name, action)
    if (action === 'remove' && activeFriend.value === name) {
      activeFriend.value = null
    }
    await syncStateFromServer()
    if (action === 'remove') {
      showToast('已刪除好友。')
    }
  } catch (err) {
    handleApiError(err)
  }
}

// 401 未授權自動清除記憶體登入狀態（比照 IG / X Session 過期機制）
setUnauthorizedHandler(() => {
  clearInMemorySession()
  showToast('登入已過期，請重新登入。')
})

void bootstrapSession()

window.addEventListener('hashchange', () => {
  if (isAuthenticated.value) syncFromHash()
})

const ticker = setInterval(() => {
  void refresh()
}, 30000)
const onWindowFocus = (): void => {
  void refresh()
}
window.addEventListener('focus', onWindowFocus)

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    clearInterval(ticker)
    window.removeEventListener('focus', onWindowFocus)
  })
}

export function useAppStore() {
  return {
    tags,
    ended,
    range,
    clock,
    propose,
    vote,
    canDelete,
    refresh,
    bootstrapSession,
    sessionLoading,
    state,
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
    requestPasswordReset,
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
    updatePendingApplication,
    withdrawApplication,
    removeInboxItems,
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
