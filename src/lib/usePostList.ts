"use client"
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from './supabase'

export const pageSize = 20
export type PageQuery = { offset: number; postId: string | null; category: string; userId?: string }
export type PageItem = { id: string }

export async function loadBoardPage(board: string, {offset, postId, category, userId}: PageQuery) {
  const db = createClient()
  let query = db.from('posts')
    .select('*, profiles:user_id(nickname, avatar_url, rank_level, branch)')
    .eq('board_type', board)
  if (category !== '전체') query = query.eq('category',category)
  if (postId) query = query.eq('id',postId)
  const {data, error} = await query.order('created_at',{ascending:false})
    .order('id',{ascending:false}).range(offset,offset+pageSize)
  if (error || !data) throw new Error('목록 조회 실패')
  const ids = data.map(row => row.id)
  const own = async (table: string) => {
    if (!userId || !ids.length) return new Set()
    const result = await db.from(table).select('post_id').eq('user_id',userId).in('post_id',ids)
    if (result.error) throw new Error('활동 조회 실패')
    return new Set(result.data.map(row => row.post_id))
  }
  const [likes, bookmarks] = await Promise.all([own('post_likes'),own('post_bookmarks')])
  return data.map(p => ({...p, isLiked:likes.has(p.id), isBookmarked:bookmarks.has(p.id),
    showComments:false, commentsList:[]}))
}

export function usePostList<T extends PageItem>(loader: (args: PageQuery) => Promise<T[]>,
  category: string, userId?: string, connection?: string | null) {
  const postId = useSearchParams().get('post')
  const [rows,setRows] = useState<T[]>([])
  const [loading,setLoading] = useState(true)
  const [failed,setFailed] = useState(false)
  const [more,setMore] = useState(false)
  const request = useRef(0)
  const invalidate = useCallback(() => { request.current++ }, [])
  const read = useCallback(async (offset: number) => {
    const current = ++request.current
    setLoading(true)
    setFailed(false)
    if (!offset) { setRows([]); setMore(false) }
    try {
      const result = await loader({ offset, category, userId, postId })
      if (current !== request.current) return
      setMore(!postId && result.length > pageSize)
      setRows(old => {
        const kept = offset ? old : []
        const seen = new Set(kept.map(p => p.id))
        return [...kept, ...result.slice(0,pageSize).filter(p => !seen.has(p.id))]
      })
    } catch {
      if (current === request.current) setFailed(true)
    } finally {
      if (current === request.current) setLoading(false)
    }
  }, [category, userId, postId, loader])
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void read(0)
      else invalidate()
    }
    const timer = setTimeout(refresh, 0)
    document.addEventListener('visibilitychange',refresh)
    return () => {
      invalidate()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',refresh)
    }
  }, [read, connection, invalidate])
  return { rows,setRows,loading,failed,more,postId,read }
}

export async function setReaction(target: string, feed: boolean, desired: boolean) {
  const {data,error} = await createClient().rpc('set_reaction', {target,feed,desired})
  if (error || typeof data !== 'number') {
    alert('좋아요를 저장하지 못했습니다. 다시 시도해 주세요.')
    return null
  }
  return data
}
