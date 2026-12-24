"use client"
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { communityHref } from '@/lib/communityModel'
import { createClient } from '@/lib/supabase'

interface Notice { id: string; title: string }
const ROTATION_MS = 5000

export default function NoticeTicker() {
  const [notices, setNotices] = useState<Notice[] | null>()
  const [attempt, retry] = useState(0)
  const [index, setIndex] = useState(0)
  const [hasAdvanced, setHasAdvanced] = useState(false)
  const [paused, setPaused] = useState(false)
  const [interacting, setInteracting] = useState(false)
  const count = notices?.length ?? 0
  const current = notices?.[index]
  const previous = hasAdvanced && count > 1 ? notices?.[(index + count - 1) % count] : undefined

  function advance() {
    setIndex(value => (value + 1) % count)
    setHasAdvanced(true)
  }

  useEffect(() => {
    let active = true
    createClient().from('posts').select('id,title')
      .eq('board_type', 'military_board').eq('category', '공지사항')
      .order('created_at', {ascending: false}).order('id', {ascending: false}).limit(5)
      .then(({data, error}) => { if (active) setNotices(error ? null : data) })
    return () => { active = false }
  }, [attempt])

  useEffect(() => {
    if (count < 2 || paused || interacting) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const timer = window.setInterval(() => {
      if (document.hidden || motion.matches) return
      setIndex(value => (value + 1) % count)
      setHasAdvanced(true)
    }, ROTATION_MS)
    return () => window.clearInterval(timer)
  }, [count, paused, interacting])

  return <section className="mili-panel home-notice" aria-label="공지사항"
    onFocus={event => { if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(true) }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false) }}>
    <Link className="home-notice-label mili-item" href={communityHref('board', undefined, '공지사항')}>공지사항</Link>
    <div className="home-notice-window" aria-live="off">
      {current ? <div className="home-notice-track" key={current.id}>
        {previous && <span className="home-notice-previous" aria-hidden="true">{previous.title}</span>}
        <Link className="home-notice-title" href={communityHref('board', current.id)}>{current.title}</Link>
      </div> : notices === null ? <button className="home-notice-title" onClick={() => { setNotices(undefined); setIndex(0); setHasAdvanced(false); retry(n => n + 1) }}>
        공지 조회 실패 · 다시 시도
      </button> : <span className="home-notice-title">{notices ? '등록된 공지가 없습니다.' : '불러오는 중…'}</span>}
    </div>
    {count > 1 && <div className="home-notice-controls">
      <button type="button" aria-label={paused ? '공지 자동 전환 재생' : '공지 자동 전환 일시정지'} onClick={() => { setInteracting(false); setPaused(value => !value) }}>
        <span aria-hidden="true">{paused ? '▶' : 'Ⅱ'}</span>
      </button>
      <button type="button" aria-label="다음 공지" onClick={advance}><span aria-hidden="true">›</span></button>
    </div>}
  </section>
}
