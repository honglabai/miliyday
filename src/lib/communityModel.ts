import { firstAuthor, type AuthorSummary, type FeedPostRow, type PostRow, type Visibility, type WithAuthor } from '../types/database'

export type CommunitySection = 'all' | 'board' | 'benefits' | 'share'
export type PostSection = Exclude<CommunitySection, 'all'>
export const sectionLabels: Record<CommunitySection, string> = { all: '전체', board: '소통', benefits: '혜택', share: '생활공유' }
export const boardCategories = ['공지사항', '자유', '질문', '꿀팁', '부대자랑', '고민상담']
export const benefitCategories = ['PX핫템', '병영혜택', '할인정보', '행사안내', '프로모션']
export const visibilityLabels: Record<Visibility, string> = { public: '전체공개', connections: '지인만', private: '나만보기' }
export const boardType = (section: 'board' | 'benefits') => section === 'board' ? 'military_board' : 'benefits'
export const categoriesFor = (section: CommunitySection) => section === 'board' ? boardCategories : section === 'benefits' ? benefitCategories : []
export function isSection(value: string | null): value is CommunitySection {
  return value !== null && Object.hasOwn(sectionLabels, value)
}

export interface CommunityPost {
  id: string
  section: PostSection
  ownerId: string | null
  author: AuthorSummary | null
  title: string
  body: string
  category: string | null
  images: string[]
  visibility: Visibility
  createdAt: string
  likes: number
  comments: number
  liked: boolean
  bookmarked: boolean
}

export function fromBoard(row: WithAuthor<PostRow>, liked = false, bookmarked = false): CommunityPost {
  return {
    id: row.id, section: row.board_type === 'benefits' ? 'benefits' : 'board',
    ownerId: row.user_id, author: firstAuthor(row.profiles), title: row.title ?? '',
    body: row.body ?? '', category: row.category, images: row.image_url ? [row.image_url] : [],
    visibility: 'public', createdAt: row.created_at, likes: row.likes_count ?? 0,
    comments: row.comments_count ?? 0, liked, bookmarked,
  }
}

export function fromFeed(row: WithAuthor<FeedPostRow>, liked = false): CommunityPost {
  return {
    id: row.id, section: 'share', ownerId: row.user_id, author: firstAuthor(row.profiles),
    title: '', body: row.caption ?? '', category: null, images: row.images ?? [],
    visibility: row.visibility ?? 'connections', createdAt: row.created_at,
    likes: row.likes ?? 0, comments: row.comments_count ?? 0, liked, bookmarked: false,
  }
}

export const postKey = (post: Pick<CommunityPost, 'section' | 'id'>) => `${post.section}:${post.id}`
export function communityHref(section: CommunitySection, id?: string, category?: string) {
  const query = new URLSearchParams()
  if (section !== 'all') query.set('section', section)
  if (id) query.set('post', id)
  if (category && category !== '전체') query.set('category', category)
  return '/board' + (query.size ? '?' + query.toString() : '')
}

// Preserve PostgreSQL sub-millisecond time precision in interleaved results.
function timestamp(value: string) {
  const millis = Date.parse(value)
  const fraction = value.match(/\.(\d+)(?:Z|[+-])/i)?.[1] ?? ''
  return [Number.isFinite(millis) ? millis : 0, Number(fraction.padEnd(6, '0').slice(3, 6)) || 0]
}
export function comparePosts(a: CommunityPost, b: CommunityPost) {
  const [at, ap] = timestamp(a.createdAt), [bt, bp] = timestamp(b.createdAt)
  return bt - at || bp - ap || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0) || a.section.localeCompare(b.section)
}

export function readCommunityLocation(path: string, params: { get(name: string): string | null }) {
  const legacySection = path === '/benefits' ? 'benefits' : path === '/share' ? 'share' : 'all'
  const requested = params.get('section')
  const postId = params.get('post')
  let section: CommunitySection = isSection(requested) ? requested : legacySection
  if (postId && section === 'all') section = 'board'
  const category = params.get('category')
  const validCategory = category && (categoriesFor(section).includes(category) || (section === 'share' && category === '내 글'))
  return {section, postId, category: !postId && validCategory ? category : '전체'}
}

export function formatTimeAgo(dateString: string) {
  const diff = Date.now() - new Date(dateString).getTime()
  const seconds = Math.floor(diff / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  if (seconds < 60) return '방금 전'
  if (minutes < 60) return `${minutes}분 전`
  if (hours < 24) return `${hours}시간 전`
  if (days < 7) return `${days}일 전`

  const d = new Date(dateString)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}
