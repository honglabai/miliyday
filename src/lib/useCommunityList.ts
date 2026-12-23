"use client"
import { useCallback, useEffect, useRef, useState } from 'react'
import { COMMUNITY_PAGE_SIZE, fetchCommunitySource, sourcesFor, type CommunityQuery, type CommunitySource, type Cursor } from './communityData'
import { comparePosts, postKey, type CommunityPost } from './communityModel'

interface SourceState {
  source: CommunitySource
  cursor?: Cursor
  buffer: CommunityPost[]
  done: boolean
  failed: boolean
}

export function useCommunityList(query: CommunityQuery) {
  const {section, category, postId, userId} = query
  const [rows, setRows] = useState<CommunityPost[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState<CommunitySource[]>([])
  const [more, setMore] = useState(false)
  const [revision,setRevision] = useState(0)
  const sources = useRef<SourceState[]>([])
  const generation = useRef(0)
  const busy = useRef(false)
  const seen = useRef(new Set<string>())

  const read = useCallback(async (reset = false, retry = false, wanted = COMMUNITY_PAGE_SIZE) => {
    if (!reset && busy.current) return
    if (reset) {
      generation.current++
      sources.current = sourcesFor({section, category, postId, userId}).map(source => ({
        source, buffer: [], done: false, failed: false,
      }))
      seen.current = new Set()
      setRows([])
      setFailed([])
      setMore(false)
      setRevision(n => n+1)
    }
    const current = generation.current
    busy.current = true
    setLoading(true)
    const query = {section, category, postId, userId}
    const states = sources.current
    if (retry) states.forEach(state => { state.failed = false })
    const page: CommunityPost[] = []
    try {
      while (page.length < wanted) {
        // Ensure each available source has a head before choosing the next item.
        await Promise.all(states.filter(s => !s.done && !s.failed && !s.buffer.length).map(async state => {
          try {
            while (!state.done && !state.buffer.length) {
              const result = await fetchCommunitySource(state.source, query, state.cursor)
              if (generation.current !== current) return
              if (result.cursor) {
                if (state.cursor?.id === result.cursor.id && state.cursor.createdAt === result.cursor.createdAt) throw new Error('커서가 갱신되지 않았습니다.')
                state.cursor = result.cursor
              }
              state.buffer = result.rows
              state.done = result.done
            }
          } catch {
            state.failed = true
          }
        }))
        if (generation.current !== current) return
        const next = states.filter(s => s.buffer.length).sort((a,b) => comparePosts(a.buffer[0], b.buffer[0]))[0]
        if (!next) break
        const item = next.buffer.shift()!
        const key = postKey(item)
        if (seen.current.has(key)) continue
        seen.current.add(key)
        page.push(item)
      }
      const errors = states.filter(s => s.failed).map(s => s.source)
      setFailed(errors)
      setMore(!postId && states.some(s => !s.failed && (s.buffer.length > 0 || !s.done)))
      setRows(old => [...old, ...page].sort(comparePosts))
    } finally {
      if (generation.current === current) {
        busy.current = false
        setLoading(false)
      }
    }
  }, [section, category, postId, userId])

  const restore = useRef<{count:number;y:number} | null>(null)
  const [restored,setRestored] = useState(false)
  const storageKey = 'mili-community-position:'+JSON.stringify([userId ?? 'guest',section,category,postId])
  useEffect(() => {
    const invalidate = () => { generation.current++; busy.current = false }
    const refresh = () => {
      if (document.hidden) {
        invalidate()
        // Avoid retaining the previously visible private list during a recheck.
        setRows([])
        setFailed([])
        setMore(false)
        setLoading(true)
      } else {
        let position = {count: COMMUNITY_PAGE_SIZE,y:0}
        try {
          const previous = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
          if (previous && Number.isSafeInteger(previous.count) && previous.count >= 0 && Number.isFinite(previous.y)) {
            position = {count:Math.min(1000,Math.max(COMMUNITY_PAGE_SIZE,previous.count)),y:Math.max(0,previous.y)}
          }
        } catch { /* browsing state is optional */ }
        restore.current = position
        setRestored(false)
        void read(true,false,position.count)
      }
    }
    const timer = setTimeout(refresh, 0)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      invalidate()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [read,storageKey])

  useEffect(() => {
    if (loading || !restore.current) return
    const position = restore.current
    restore.current = null
    const frame = requestAnimationFrame(() => {
      window.scrollTo({top:position.y,behavior:'instant'})
      setRestored(true)
    })
    return () => cancelAnimationFrame(frame)
  }, [loading,rows])

  useEffect(() => {
    if (!restored || loading) return
    const save = () => {
      try { sessionStorage.setItem(storageKey,JSON.stringify({count:rows.length,y:window.scrollY})) }
      catch { /* storage may be disabled */ }
    }
    save()
    window.addEventListener('scroll',save,{passive:true})
    return () => window.removeEventListener('scroll',save)
  }, [storageKey,rows.length,restored,loading])

  return {rows, setRows, loading, failed, more, read, revision}
}
