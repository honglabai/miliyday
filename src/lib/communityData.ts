import { createClient } from '@/lib/supabase'
import { firstAuthor, type AuthorSummary, type CommentRow, type FeedCommentRow, type FeedPostRow, type PostRow, type Visibility, type WithAuthor } from '@/types/database'
import { boardType, fromBoard, fromFeed, type CommunityPost, type CommunitySection, type PostSection } from './communityModel'

const authorFields = 'profiles:user_id(nickname,avatar_url,rank_level,branch)'
const boardFields = 'id,user_id,title,body,category,board_type,image_url,likes_count,comments_count,created_at,profiles:user_id(nickname,avatar_url,rank_level,branch)'
const feedFields = 'id,user_id,caption,images,visibility,likes,comments_count,created_at,profiles:user_id(nickname,avatar_url,rank_level,branch)'
export const COMMUNITY_PAGE_SIZE = 20
export type CommunitySource = 'posts' | 'feed'
export type Cursor = { id: string; createdAt: string }
export interface CommunityQuery {
  section: CommunitySection
  category: string
  postId: string | null
  userId?: string
}

export function sourcesFor(query: CommunityQuery): CommunitySource[] {
  return query.section === 'all' ? ['posts', 'feed'] : query.section === 'share' ? ['feed'] : ['posts']
}

function cursorCondition(cursor: Cursor) {
  // These values come from UUID and timestamptz database columns, not search input.
  return `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`
}

export async function fetchCommunitySource(source: CommunitySource, query: CommunityQuery, cursor?: Cursor) {
  const db = createClient()
  if (source === 'posts') {
    let request = db.from('posts').select(boardFields)
    if (query.section === 'all') request = request.in('board_type', ['military_board', 'benefits'])
    else request = request.eq('board_type', boardType(query.section === 'benefits' ? 'benefits' : 'board'))
    if (query.postId) request = request.eq('id', query.postId)
    else if (query.category !== '전체') request = request.eq('category', query.category)
    if (cursor) request = request.or(cursorCondition(cursor))
    const {data, error} = await request.order('created_at', {ascending: false}).order('id', {ascending: false}).limit(COMMUNITY_PAGE_SIZE)
    if (error || !data) throw new Error('게시판 조회 실패')
    const rows = data as unknown as WithAuthor<PostRow>[]
    const ids = rows.map(row => row.id)
    const own = async (table: 'post_likes' | 'post_bookmarks') => {
      if (!query.userId || !ids.length) return new Set<string>()
      const result = await db.from(table).select('post_id').eq('user_id', query.userId).in('post_id', ids)
      if (result.error || !result.data) throw new Error('내 활동 조회 실패')
      return new Set<string>(result.data.map(row => row.post_id))
    }
    const [likes, bookmarks] = await Promise.all([own('post_likes'), own('post_bookmarks')])
    return {rows:rows.map(row => fromBoard(row, likes.has(row.id), bookmarks.has(row.id))),
      cursor:rows.at(-1) ? {id:rows.at(-1)!.id, createdAt:rows.at(-1)!.created_at} : undefined,
      done:!!query.postId || rows.length < COMMUNITY_PAGE_SIZE}
  }
  // All feed reads continue through the SECURITY INVOKER RPC and its existing RLS policy.
  if (query.category === '내 글' && !query.userId && !query.postId) return {rows:[],cursor:undefined,done:true}
  let request = db.rpc('visible_feed').select(feedFields)
  if (!query.userId) request = request.eq('visibility','public')
  if (query.postId) request = request.eq('id', query.postId)
  else if (query.category === '내 글') request = request.eq('user_id', query.userId!)
  else request = request.neq('visibility', 'private')
  if (cursor) request = request.or(cursorCondition(cursor))
  const {data, error} = await request.order('created_at', {ascending: false}).order('id', {ascending: false}).limit(COMMUNITY_PAGE_SIZE)
  if (error || !Array.isArray(data)) throw new Error('생활공유 조회 실패')
  const rows = data as unknown as WithAuthor<FeedPostRow>[]
  // Defense in depth for private rows. Linked access is decided by RLS,
  // including the case of a soldier with several approved connections.
  const visibleRows = rows.filter(row => row.visibility === 'public' || (!!query.userId &&
    (row.user_id === query.userId || row.visibility === 'connections')))
    .filter(row => query.category !== '내 글' || row.user_id === query.userId)
    .filter(row => query.postId || query.category === '내 글' || row.visibility !== 'private')
  const liked = new Set<string>()
  if (query.userId && visibleRows.length) {
    const result = await db.from('feed_likes').select('feed_post_id').eq('user_id', query.userId).in('feed_post_id', visibleRows.map(row => row.id))
    if (result.error || !result.data) throw new Error('좋아요 조회 실패')
    result.data.forEach(row => liked.add(row.feed_post_id))
  }
  const tail = rows.at(-1)
  return {rows:visibleRows.map(row => fromFeed(row, liked.has(row.id))),
    cursor:tail ? {id:tail.id,createdAt:tail.created_at} : undefined,
    done:!!query.postId || rows.length < COMMUNITY_PAGE_SIZE}
}

export interface PostDraft {
  section: PostSection
  title: string
  body: string
  category: string
  images: string[]
  visibility: Visibility
}

export async function createCommunityPost(draft: PostDraft, userId: string, id: string): Promise<CommunityPost> {
  const db = createClient()
  const feed = draft.section === 'share'
  const values = feed
    ? {id, user_id: userId, caption: draft.body.trim(), images: draft.images, visibility: draft.visibility}
    : {id, user_id: userId, title: draft.title.trim(), body: draft.body.trim(), category: draft.category,
      image_url: draft.images[0] || null, board_type: boardType(draft.section === 'benefits' ? 'benefits' : 'board'), likes_count: 0, comments_count: 0}
  const table = feed ? 'feed_posts' : 'posts'
  const fields = feed ? feedFields : boardFields
  const {data, error} = await db.from(table).insert(values).select(fields).single()
  let row = data
  if (error || !data) {
    // A retry after a lost response uses the same UUID. Only recognize a
    // previously saved row owned by this caller, subject to existing RLS.
    const existing = await db.from(table).select(fields).eq('id', id).eq('user_id', userId).maybeSingle()
    if (existing.error || !existing.data) throw new Error('글 저장 실패')
    row = existing.data
  }
  return feed ? fromFeed(row as unknown as WithAuthor<FeedPostRow>) : fromBoard(row as unknown as WithAuthor<PostRow>)
}

export async function updateCommunityPost(post: CommunityPost, draft: Pick<PostDraft, 'title' | 'body' | 'category'>) {
  const feed = post.section === 'share'
  const values = feed ? {caption: draft.body.trim()} : {title: draft.title.trim(), body: draft.body.trim(), category: draft.category}
  const result = await createClient().from(feed ? 'feed_posts' : 'posts').update(values).eq('id', post.id).select('id').single()
  if (result.error || !result.data) throw new Error('글 수정 실패')
}
export async function deleteCommunityPost(post: CommunityPost) {
  const result = await createClient().from(post.section === 'share' ? 'feed_posts' : 'posts').delete().eq('id', post.id).select('id').single()
  if (result.error || !result.data) throw new Error('글 삭제 실패')
}
export async function setBookmark(post: CommunityPost, userId: string, desired: boolean) {
  if (post.section === 'share') return
  const row = {post_id: post.id, user_id: userId}
  const table = createClient().from('post_bookmarks')
  const {error} = desired ? await table.insert(row) : await table.delete().match(row)
  if (error) throw new Error('찜 저장 실패')
}

export interface CommunityComment {
  id: string
  author: AuthorSummary | null
  body: string
  createdAt: string
}
const normalizeComment = (row: WithAuthor<CommentRow | FeedCommentRow>): CommunityComment => ({
  id: row.id, author: firstAuthor(row.profiles), body: row.body, createdAt: row.created_at,
})
export async function loadCommunityComments(post: CommunityPost) {
  const feed = post.section === 'share'
  const {data, error} = await createClient().from(feed ? 'feed_comments' : 'comments')
    .select('id,user_id,body,created_at,' + authorFields)
    .eq(feed ? 'feed_post_id' : 'post_id', post.id).order('created_at', {ascending: true}).order('id', {ascending: true})
  if (error || !data) throw new Error('댓글 조회 실패')
  return (data as unknown as WithAuthor<CommentRow | FeedCommentRow>[]).map(normalizeComment)
}
export async function addCommunityComment(post: CommunityPost, userId: string, body: string) {
  const feed = post.section === 'share'
  const {data, error} = await createClient().from(feed ? 'feed_comments' : 'comments')
    .insert({[feed ? 'feed_post_id' : 'post_id']: post.id, user_id: userId, body})
    .select('id,user_id,body,created_at,' + authorFields).single()
  if (error || !data) throw new Error('댓글 저장 실패')
  return normalizeComment(data as unknown as WithAuthor<CommentRow | FeedCommentRow>)
}

export async function loadLatestNotice() {
  const {data, error} = await createClient().from('posts').select('id,title')
    .eq('board_type', 'military_board').eq('category', '공지사항')
    .order('created_at', {ascending: false}).order('id', {ascending: false}).limit(1)
  if (error) throw new Error('공지 조회 실패')
  return data?.[0] ?? null
}

export async function setReaction(target: string, feed: boolean, desired: boolean) {
  const {data,error} = await createClient().rpc('set_reaction', {target,feed,desired})
  if (error || typeof data !== 'number') {
    alert('좋아요를 저장하지 못했습니다. 다시 시도해 주세요.')
    return null
  }
  return data
}
