"use client"
import { useState, useEffect } from 'react'
import ServiceSummary from '@/components/ServiceSummary'
import { createClient } from '@/lib/supabase'

interface Notice { id: string; title: string; body: string; created_at: string }

function Notices() {
  const [rows, setRows] = useState<Notice[] | null>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    createClient().from('posts').select('id,title,body,created_at')
      .eq('board_type','military_board').eq('category','공지사항')
      .order('created_at', {ascending:false}).limit(5)
      .then(({data, error}) => { if (active) setRows(error ? null : data) })
    return () => { active = false }
  }, [attempt])
  return <section className="mili-panel" aria-label="공지사항">
    <h2 className="mili-section">공지사항</h2>
    {rows === undefined ? '불러오는 중…' : rows === null
      ? <button onClick={() => { setRows(undefined); retry(n => n+1) }}>공지를 불러오지 못했습니다. 다시 시도</button>
      : !rows.length ? '등록된 공지가 없습니다.' : rows.map(row => <details key={row.id}>
        <summary>{row.title}</summary>
        <time>{new Date(row.created_at).toLocaleDateString('ko-KR', {timeZone:'Asia/Seoul'})}</time>
        <p style={{whiteSpace:'pre-wrap'}}>{row.body}</p>
      </details>)}
  </section>
}

export default function Home() {
  return <div className="mili-stack"><ServiceSummary /><Notices /></div>
}
