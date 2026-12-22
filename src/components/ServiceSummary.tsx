"use client"
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useAuth } from './AuthProvider'
import MiliDDay from './MiliDDay'
import QuickActions from './QuickActions'
import SoldierPortrait from './SoldierPortrait'
import { BRANCHES, SERVICE_MONTHS, type Branch, type RankLevel } from './RankIcon'
import { calcAutoRank, getPromotionDates, RANK_LABELS } from '@/lib/rankUtils'
import { calculateServiceTime, koreaDate } from '@/lib/serviceTime'
import { loadVacationRecords, nextVacationDDay, type VacationRecord } from '@/lib/vacationUtils'

function VacationSummary({ id, shared }: { id: string; shared: boolean }) {
  const [rows, setRows] = useState<VacationRecord[] | null>()
  useEffect(() => {
    let active = true
    loadVacationRecords(id, shared).then(data => { if (active) setRows(data) })
      .catch(() => { if (active) setRows(null) })
    return () => { active = false }
  }, [id, shared])
  const next = nextVacationDDay(rows ?? [])
  return <Link className="mili-row" href="/vacation">
    <b>휴가</b><span>{rows === undefined ? '확인 중…' : rows === null ? '다시 조회하기' : next
      ? (next.days ? 'D-' + next.days : '휴가 중') + ' · ' + next.record.title : '예정된 휴가 없음'} ›</span>
  </Link>
}

export default function ServiceSummary({ detail = false }: { detail?: boolean }) {
  const { profile, connectedSoldier, isGuest } = useAuth()
  const own = profile?.user_type === 'soldier'
  const soldier = own ? profile : connectedSoldier
  const date = soldier?.enlist_date
  const branch = soldier?.branch as Branch
  const [day, setDay] = useState(() => koreaDate())
  useEffect(() => {
    const refresh = () => setDay(koreaDate())
    const timer = window.setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  if (!date || !SERVICE_MONTHS[branch]) return <section className="mili-panel">
    <h2>{own ? '입대일을 입력해 복무 기간을 확인하세요' : soldier ? '용사의 입대일이 아직 없어요' : '용사와 연결해 복무 일정을 확인하세요'}</h2>
    <Link className="mili-action" href={own ? '/mypage#edit' : '/mypage#connect'}>
      {own ? '입대일 입력' : isGuest ? '로그인 안내' : '용사 연동 관리'}
    </Link>
    {!detail && <Link className="mili-action" href="/service">복무현황 · 계산기</Link>}
  </section>

  const now = new Date(day + 'T00:00:00+09:00')
  const rank = (soldier?.rankOverride ?? calcAutoRank(date, branch, now)) as RankLevel
  const dates = getPromotionDates(date, branch)!
  const next = [dates.private1, dates.corporal, dates.sergeant]
    .map((d,i) => ({ level: (i+2) as RankLevel, date: d.toISOString().slice(0,10) }))
    .find(d => d.level > rank && d.date > day)
  const end = calculateServiceTime(date, SERVICE_MONTHS[branch], now).dischargeDate

  return <>
    <section className="mili-panel mili-hero">
      <MiliDDay
        key={date + branch}
        enlistmentDate={date}
        branch={branch}
        portrait={<SoldierPortrait className="mili-portrait" size={96} avatar={soldier?.avatar_url} />}
        heading={<h2>{soldier?.nickname || '용사'} · {BRANCHES.find(b => b.value === branch)?.label} {RANK_LABELS[rank]}</h2>}
      />
    </section>
    <section className="mili-panel">
      {isGuest ? <Link className="mili-row" href="/mypage">로그인 후 휴가를 관리할 수 있어요 ›</Link>
        : soldier?.id && <VacationSummary key={soldier.id} id={soldier.id} shared={!own} />}
      {next && <div className="mili-row"><b>다음 진급</b><span>{RANK_LABELS[next.level]} · {next.date}</span></div>}
      {detail ? <>
        <div className="mili-row"><b>입대일</b>{date} · {SERVICE_MONTHS[branch]}개월</div>
        <QuickActions dischargeDate={end} />
      </> : <Link className="mili-action" href="/service">복무현황 자세히 보기 ›</Link>}
    </section>
  </>
}
