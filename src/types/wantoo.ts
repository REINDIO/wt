export type TaskType = 'group' | 'personal'
export type LegacyTaskType = TaskType | 'activity' | 'coop'
export type ReviewMode = 'no' | 'review' | 'yes' | 'notes'
export type FeeKind = 'free' | 'split' | 'fixed'
export type FriendState = 'friend' | 'incoming' | 'pending' | 'none'
export type FriendAction = 'request' | 'accept' | 'decline' | 'cancel' | 'remove'
export type AppPage =
  | 'explore'
  | 'community'
  | 'friends'
  | 'profile'
  | 'publish'
  | 'taskdetail'
  | 'friendprofile'
export type ExploreFilter = 'all' | 'group' | 'personal' | 'saved'
export type FriendsTab = 'messages' | 'activity' | 'list'
export type ProfileTab = 'portfolio' | 'records' | 'private'
export type FriendProfileTab = 'journeys' | 'tasks'
export type TaskStatusMode = 'completed' | 'closed' | 'open'
export type ApplicationStatus = 'pending' | 'approved' | 'declined' | 'withdrawn' | 'expired'

export interface MediaItem {
  id?: string
  src?: string
  source?: string
  name: string
  type: 'image' | 'video'
}

export interface TaskMember {
  name: string
  public: boolean
  avatar?: string
}

export interface ApplicationAnswer {
  question: string
  answer: string
}

export interface TaskApplication {
  status: ApplicationStatus
  answers: ApplicationAnswer[]
  note?: string
}

export interface ApplicationSnapshot {
  nickname: string
  handle: string
  avatar: string
  age: number | null
  regions: string
  traits: string[]
  bio: string
  sex?: string
  sentAt: string
}

export interface TaskCompletion {
  id: string
  text: string
  media: MediaItem[]
  time: string
  public: boolean
  shared?: boolean
}

export interface TaskFeedEntry {
  id: string
  kind?: 'announcement' | string
  name: string
  text: string
  media: MediaItem[]
  time: string
  shared?: boolean
  public?: boolean
}

export interface TaskQuery {
  text: string
  time: string
  reply: string
}

export interface TaskFaq {
  q: string
  a: string
}

export interface TaskPoll {
  open: boolean
  end: string
  expires: number
  size: number
  votes: Record<string, boolean>
  eligible: boolean
  revoked?: string[]
  result?: string
}

export interface ChatMessage {
  name: string
  text: string
  media?: MediaItem[]
  time?: string
  welcome?: boolean
}

export interface Task {
  id: number
  type: LegacyTaskType
  title: string
  desc: string
  place: string
  date: string
  owner: string
  icon?: string
  people: number
  joined: boolean
  status: string
  media?: MediaItem[]
  members?: TaskMember[]
  tags?: string
  locationMode?: string
  region?: string
  publishedAt?: string
  registrationStart?: string
  startAt?: string
  endAt?: string
  deadline?: string
  capacity?: number | null
  feeKind?: FeeKind
  feeAmount?: number | string
  feeNote?: string
  reviewMode?: ReviewMode
  questions?: string[]
  genderRule?: string
  minAge?: number | string
  maxAge?: number | string
  condition?: string
  openFrom?: string
  openUntil?: string
  duration?: string
  sharePrompt?: string
  estimatedCost?: string
  equipment?: string
  restrictions?: string
  closed?: boolean
  removed?: boolean
  left?: boolean
  frozen?: (ChatMessage | TaskFeedEntry)[]
  participated?: boolean
  participationPublic?: boolean
  participationNotes?: ApplicationAnswer[]
  activityUnread?: boolean
  activitySequence?: number
  activityAt?: number
  reflection?: string
  resultMedia?: MediaItem[]
  public?: boolean
  legacyConverted?: boolean
  execution?: unknown
  application?: TaskApplication
  history?: TaskApplication[]
  applicationSnapshot?: ApplicationSnapshot
  snapshotHistory?: ApplicationSnapshot[]
  completions?: TaskCompletion[]
  feed?: TaskFeedEntry[]
  queries?: TaskQuery[]
  faq?: TaskFaq[]
  poll?: TaskPoll
  pastPolls?: TaskPoll[]
  ownerSeen?: string
  ownerMessage?: string
}

export interface Friend {
  name: string
  state: FriendState
  requestedAt?: string
  publicProfile?: {
    avatar?: string
    bio?: string
  }
  publicParticipations?: Task[]
}

export interface UserProfile {
  name: string
  regions: string
  sex: string
  dob: string
  complete: boolean
  bio: string
  traits?: string[]
  avatar?: string
}

export interface AuthUser {
  id: string
  email: string
  handle: string
  verified: boolean
}

export interface DateRange {
  from: string
  to: string
}

export interface AppState {
  tasks: Task[]
  friends: Friend[]
  messages: Record<string, ChatMessage[]>
  savedTaskIds: number[]
  accounts?: Record<string, string>
  profile?: UserProfile
  activitySequence?: number
}

export interface ProfileJourneyEntry extends Task {
  key: string
  record: TaskCompletion
  reflection: string
  resultMedia: MediaItem[]
  public: boolean
  date: string
  hiddenByTask?: boolean
}

export interface ProfileTaskEntry extends Task {
  key: string
  record?: TaskCompletion
  hiddenByTask?: boolean
}

export interface FriendRecordSummary {
  title: string
  text: string
  media?: MediaItem[]
}

export type ModalType =
  | 'verify'
  | 'resetPassword'
  | 'account'
  | 'confirmSnapshot'
  | 'pendingReview'
  | 'reviewApplication'
  | 'questionnaire'
  | 'publishAnnouncement'
  | 'personalQuestions'
  | 'completePersonal'
  | 'editTask'
  | 'editPersonalRecord'
  | 'editResult'
  | 'editProfile'
  | 'confirmLeaveTask'
  | 'confirmRemoveFriend'
  | 'friendRecordDetail'
  | 'friendTaskDetail'
  | 'journeyToc'
  | 'manageHiddenTasks'
  | 'rules'
  | 'pwaInstall'
  | null

export interface ModalProps {
  userId?: string
  taskId?: number
  recordId?: string
  name?: string
  preview?: boolean
  promptReason?: string
  isPrivate?: boolean
  entries?: (ProfileJourneyEntry | ProfileTaskEntry)[]
  currentKey?: string
  record?: FriendRecordSummary
  task?: Task
  onConfirmed?: () => void
  onSaved?: () => void
  onSelect?: (key: string) => void
}

export interface ModalState {
  type: ModalType
  props: ModalProps
}

export interface TaskJoinIssue {
  code: 'early' | 'closed' | 'notOpen' | 'full' | 'expired' | 'age' | 'gender'
  label: string
  toast: string
}

export interface PublishTaskPayload {
  type: TaskType
  title: string
  desc: string
  media: MediaItem[]
  locationMode: string
  region: string
  place: string
  registrationStart: string
  startAt: string
  endAt: string
  deadline: string
  capacity: number | string | null
  feeKind: FeeKind
  feeAmount: number | string
  feeNote: string
  reviewMode: ReviewMode
  questions: string[]
  genderRule: string
  minAge: number | string
  maxAge: number | string
  condition: string
  openFrom: string
  openUntil: string
  duration: string
  sharePrompt: string
  estimatedCost: string
  equipment: string
  restrictions: string
  tags: string
}

export interface UpdateTaskDetailsPayload {
  title: string
  desc: string
  place: string
  capacity: number | string | null | undefined
  condition: string
}

export interface SaveProfilePayload {
  name: string
  regions: string
  sex: string
  dob: string
  confirmDob: boolean
  bio: string
  traits?: string[]
  avatar?: string
  onSaved?: () => void
}

export interface CompletePersonalPayload {
  text: string
  media: MediaItem[]
  shared: boolean
  isPublic: boolean
}

export interface SaveTaskResultPayload {
  reflection: string
  media: MediaItem[]
  isPublic: boolean
}

export interface SavePersonalRecordPayload {
  text: string
  media: MediaItem[]
  isPublic: boolean
}

export interface InboxItem {
  key: string
  name: string
  icon?: string
  label?: string
  unread?: boolean
  task?: Task
  media?: MediaItem | null
}
