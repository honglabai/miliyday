"use client"
import { useEffect, useState, type ReactNode } from 'react'
import { SERVICE_MONTHS, type Branch } from './RankIcon'
import { calculateServiceTime, formatElapsedTime, formatRemainingTime } from '@/lib/serviceTime'

interface Props {
  enlistmentDate?: string
  branch?: Branch
  className?: string
  portrait?: ReactNode
  heading?: ReactNode
}

export default function MiliDDay({ enlistmentDate, branch = 'army', className, portrait, heading }: Props) {
  const [clock, setClock] = useState<ReturnType<typeof calculateServiceTime> | null>(null)
  useEffect(() => {
    if (!enlistmentDate) return
    let timer: number | undefined
    function tick() {
      window.clearTimeout(timer)
      if (document.hidden || !enlistmentDate) return
      const now = new Date()
      const value = calculateServiceTime(enlistmentDate, SERVICE_MONTHS[branch], now)
      setClock(value)
      if (value.remainingMs) timer = window.setTimeout(tick, 100 - now.getMilliseconds() % 100)
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [enlistmentDate, branch])

  if (!enlistmentDate) return <p>입대일을 입력해 주세요.</p>
  if (!clock) return <p>복무 기간 계산 중…</p>
  return <div className={className} style={{fontVariantNumeric:'tabular-nums'}}>
    <div className="mili-countdown">
      {portrait}
      <div>
        {heading}
        <div>전역까지</div>
        <strong role="timer" style={{fontSize:'clamp(1.4rem, 7vw, 2rem)', letterSpacing:'-.035em'}}>
          {formatRemainingTime(clock.remainingMs)}
        </strong>
      </div>
    </div>
    <div className="mili-row"><span>복무기간 중 경과</span><b>{formatElapsedTime(clock.elapsedMs)}</b></div>
    <div className="mili-row">
      <progress aria-label="복무 진행률" value={clock.percent} max={100} style={{flex:1, minWidth:70, accentColor:'#a7e795'}} />
      <b>{clock.percent}%</b>
    </div>
    <div style={{fontSize:'0.94rem'}}>전역일 {clock.dischargeDate.replaceAll('-', '.')} 08:00 (한국)</div>
  </div>
}
