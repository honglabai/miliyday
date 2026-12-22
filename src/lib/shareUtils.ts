import { pageSize, type PageQuery } from './usePostList'
import { createClient } from '@/lib/supabase'
import { firstAuthor, type FeedCommentRow, type FeedPostRow, type WithAuthor } from '@/types/database'

export interface FeedItem {
  id: string
  ownerId: string
  ownerName: string
  ownerNickname: string
  ownerAvatar: string
  ownerRank: number
  ownerBranch: string
  caption: string
  images: string[] // URLs or Base64
  visibility: 'public' | 'connections' | 'private'
  createdAt: string
  liked?: boolean
  likes: number
  comments: number
  showComments?: boolean
  commentsList?: FeedComment[]
}

export interface FeedComment {
  id: string
  userId: string
  userName: string
  userAvatar: string
  userRank: number
  userBranch: string
  body: string
  createdAt: string
}

// Load feed from Supabase (includes owner profile info via join)
export async function loadFeed({offset,postId,userId}: PageQuery): Promise<FeedItem[]> {
  const supabase = createClient()
  let query = supabase.rpc('visible_feed')
    .select(`
      id, user_id, caption, images, visibility, likes, comments_count, created_at,
      profiles:user_id ( nickname, avatar_url, rank_level, branch )
    `)
  if (postId) query = query.eq('id',postId)
  const { data, error } = await query.order('created_at', {ascending:false})
    .order('id',{ascending:false}).range(offset,offset+pageSize)
  if (error || !Array.isArray(data)) throw new Error('생활공유 조회 실패')
  const liked = new Set<string>()
  if (userId && data.length) {
    const reactions = await supabase.from('feed_likes').select('feed_post_id')
      .eq('user_id',userId).in('feed_post_id', (data as FeedPostRow[]).map(p => p.id))
    if (reactions.error) throw new Error('좋아요 조회 실패')
    reactions.data.forEach(r => liked.add(r.feed_post_id))
  }
  return (data as WithAuthor<FeedPostRow>[]).map((row) => {
    const author = firstAuthor(row.profiles)
    return {
      id: row.id,
      ownerId: row.user_id || '',
      ownerName: '사용자',
      ownerNickname: author?.nickname || '',
      ownerAvatar: author?.avatar_url || '',
      ownerRank: author?.rank_level || 1,
      ownerBranch: author?.branch || 'army',
      caption: row.caption || '',
      images: row.images || [],
      visibility: row.visibility || 'connections',
      createdAt: row.created_at,
      liked: liked.has(row.id),
      likes: row.likes || 0,
      comments: row.comments_count || 0,
    }
  })
}

// Add a new post to Supabase
export async function addPost(post: {
  userId: string
  caption: string
  images: string[]
  visibility: string
}): Promise<FeedItem | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('feed_posts')
    .insert({
      user_id: post.userId,
      caption: post.caption,
      images: post.images,
      visibility: post.visibility,
    })
    .select(`
      id, user_id, caption, images, visibility, likes, comments_count, created_at,
      profiles:user_id ( nickname, avatar_url, rank_level, branch )
    `)
    .single()

  if (error || !data) return null

  const row = data as WithAuthor<FeedPostRow>
  const author = firstAuthor(row.profiles)

  return {
    id: row.id,
    ownerId: row.user_id || '',
    ownerName: '사용자',
    ownerNickname: author?.nickname || '',
    ownerAvatar: author?.avatar_url || '',
    ownerRank: author?.rank_level || 1,
    ownerBranch: author?.branch || 'army',
    caption: row.caption || '',
    images: row.images || [],
    visibility: row.visibility || 'connections',
    createdAt: row.created_at,
    likes: row.likes || 0,
    comments: row.comments_count || 0,
  }
}

// Delete a feed post
export async function deleteFeedPost(postId: string): Promise<boolean> {
  const supabase = createClient()
  const { error } = await supabase
    .from('feed_posts')
    .delete()
    .eq('id', postId).select('id').single()
  return !error
}

// Edit a feed post caption
export async function editFeedPost(postId: string, newCaption: string): Promise<boolean> {
  const supabase = createClient()
  const { error } = await supabase
    .from('feed_posts')
    .update({ caption: newCaption })
    .eq('id', postId).select('id').single()
  return !error
}

// Format time elapsed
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

// Load comments for a feed post
export async function loadFeedComments(postId: string): Promise<FeedComment[] | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('feed_comments')
    .select(`
      id, user_id, body, created_at,
      profiles:user_id ( nickname, avatar_url, rank_level, branch )
    `)
    .eq('feed_post_id', postId)
    .order('created_at', { ascending: true })

  if (error || !data) return null

  return (data as WithAuthor<FeedCommentRow>[]).map((row) => {
    const author = firstAuthor(row.profiles)
    return {
      id: row.id,
      userId: row.user_id,
      userName: author?.nickname || '사용자',
      userAvatar: author?.avatar_url || '',
      userRank: author?.rank_level || 1,
      userBranch: author?.branch || 'army',
      body: row.body || '',
      createdAt: row.created_at,
    }
  })
}

// Add a comment to a feed post
export async function addFeedComment(postId: string, userId: string, body: string): Promise<FeedComment | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('feed_comments')
    .insert({ feed_post_id: postId, user_id: userId, body })
    .select(`
      id, user_id, body, created_at,
      profiles:user_id ( nickname, avatar_url, rank_level, branch )
    `)
    .single()

  if (error || !data) return null

  const row = data as WithAuthor<FeedCommentRow>
  const author = firstAuthor(row.profiles)

  return {
    id: row.id,
    userId: row.user_id,
    userName: author?.nickname || '사용자',
    userAvatar: author?.avatar_url || '',
    userRank: author?.rank_level || 1,
    userBranch: author?.branch || 'army',
    body: row.body || '',
    createdAt: row.created_at,
  }
}
