"use client"
import { calculateServiceTime, koreaDate } from '@/lib/serviceTime'
import React, { useState, useMemo, useRef, useEffect } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { SERVICE_MONTHS, BRANCHES, type Branch, type RankLevel } from '@/components/RankIcon'
import { RANK_LABELS, calcAutoRank, getPromotionDates } from '@/lib/rankUtils'
import {
  SALARY_BY_RANK, SAVINGS, calcMonthlySalaries,
  calcTotalSalary, calcSavings
} from '@/lib/salaryUtils'

const RANK_COLORS: Record<number, string> = {
  1: '#475569', // 이병 - gray
  2: '#225ebc', // 일병 - blue
  3: '#6d39b6', // 상병 - purple
  4: '#905500', // 병장 - gold
}

function formatWon(n: number): string {
  if (n >= 100000000) return `${(n / 100000000).toFixed(1)}억`
  if (n >= 10000) return `${Math.round(n / 10000).toLocaleString()}만`
  return n.toLocaleString()
}

function formatWonFull(n: number): string {
  return n.toLocaleString() + '원'
}

function formatDateKr(d: Date) {
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`
}
function daysUntil(target: Date) {
  const now = new Date(koreaDate())
  return Math.ceil((target.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
}

export default function SalaryPage() {
  const { profile: viewer, connectedSoldier } = useAuth()
  const profile = viewer?.user_type === 'soldier' ? viewer : connectedSoldier
  const branch = (profile?.branch as Branch) || 'army'
  const enlistDate = profile?.enlist_date || ''
  // Use auto-calculated rank from enlistment date
  const rankLevel: RankLevel = (profile?.rankOverride as RankLevel) ?? (enlistDate ? calcAutoRank(enlistDate, branch) : ((profile?.rank_level as RankLevel) || 1))
  const totalServiceMonths = SERVICE_MONTHS[branch]
  const branchInfo = BRANCHES.find(b => b.value === branch)!

  // Discharge date and promotions use the same calendar as Home
  const { dischargeDate, promotionDates } = useMemo(() => {
    if (!enlistDate) return { dischargeDate: null, promotionDates: null }
    const discharge = new Date(calculateServiceTime(enlistDate, totalServiceMonths, new Date()).dischargeDate)
    const promos = getPromotionDates(enlistDate, branch)
    return { dischargeDate: discharge, promotionDates: promos }
  }, [enlistDate, branch, totalServiceMonths])

  const [monthlyDeposit, setMonthlyDeposit] = useState(550000)
  const timelineRef = useRef<HTMLDivElement>(null)

  const monthlyEntries = useMemo(() => calcMonthlySalaries(enlistDate, branch), [enlistDate, branch])
  const totalSalary = useMemo(() => calcTotalSalary(monthlyEntries), [monthlyEntries])
  const savingsResult = useMemo(() => calcSavings(monthlyDeposit, totalServiceMonths), [monthlyDeposit, totalServiceMonths])

  // Scroll timeline to current month
  useEffect(() => {
    if (!timelineRef.current || !enlistDate) return
    const enlist = new Date(enlistDate)
    const now = new Date(koreaDate())
    const monthsPassed = (now.getUTCFullYear() - enlist.getUTCFullYear()) * 12 + (now.getUTCMonth() - enlist.getUTCMonth())
    const el = timelineRef.current.children[Math.max(0, monthsPassed)] as HTMLElement
    if (el) el.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [enlistDate])

  const currentSalary = SALARY_BY_RANK[rankLevel]

  // Next promotion info
  const nextPromotion = useMemo(() => {
    if (!promotionDates) return null
    const now = new Date(koreaDate())
    const promos = [
      { rank: 2 as RankLevel, date: promotionDates.private1, label: '일병' },
      { rank: 3 as RankLevel, date: promotionDates.corporal, label: '상병' },
      { rank: 4 as RankLevel, date: promotionDates.sergeant, label: '병장' },
    ]
    return promos.find(p => p.date > now && p.rank > rankLevel) || null
  }, [promotionDates, rankLevel])

  if (!profile) return <a className="mili-page mili-panel mili-message" href="/mypage#connect">용사를 연동하면 월급을 확인할 수 있어요.</a>

  // Donut chart for savings
  const donutSize = 140
  const donutStroke = 20
  const donutRadius = (donutSize - donutStroke) / 2
  const donutCirc = 2 * Math.PI * donutRadius
  const total = savingsResult.totalAmount || 1
  const principalPct = savingsResult.totalPrincipal / total
  const matchingPct = savingsResult.matchingAmount / total
  const interestPct = savingsResult.interest / total

  return (
    <div className="mili-page mili-cards">

      {/* ── 월급 대시보드 ── */}
      <div style={{
        background: 'linear-gradient(135deg, #1e293b, #334155)',
        borderRadius: '20px', padding: 'var(--card-padding)', color: '#fff',
        boxShadow: '0 8px 24px rgba(30,41,59,0.3)',
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{
          position: 'absolute', top: '-20px', right: '-20px', width: '80px', height: '80px',
          borderRadius: '50%', background: 'rgba(251,191,36,0.1)',
        }} />
        <div style={{
          position: 'absolute', bottom: '-30px', left: '20px', width: '60px', height: '60px',
          borderRadius: '50%', background: 'rgba(139,92,246,0.08)',
        }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <span style={{ fontSize: '22px' }}>💰</span>
          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>월급 현황 · {branchInfo.label} · 2026년 기준</h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '4px' }}>
          <span style={{
            fontSize: '13px', fontWeight: 700, padding: '3px 5px', borderRadius: '20px',
            background: 'rgba(255,255,255,0.12)', color: '#fde68a',
          }}>
            {RANK_LABELS[rankLevel]}
          </span>
          <span style={{ fontSize: '28px', fontWeight: 900, letterSpacing: '-1px' }}>
            {formatWonFull(currentSalary)}
          </span>
        </div>

        <div style={{
          display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: 'var(--card-gap)',
        }}>
          <div style={{
            padding: 'var(--subcard-padding)', borderRadius: '12px',
            background: 'rgba(255,255,255,0.08)', backdropFilter: 'blur(8px)',
          }}>
            <div style={{ fontSize: '12px', opacity: 0.7 }}>복무기간 총 월급</div>
            <div style={{ fontSize: '18px', fontWeight: 800, marginTop: '2px' }}>
              {formatWon(totalSalary)}원
            </div>
          </div>
          <div style={{
            padding: 'var(--subcard-padding)', borderRadius: '12px',
            background: 'rgba(255,255,255,0.08)', backdropFilter: 'blur(8px)',
          }}>
            <div style={{ fontSize: '12px', opacity: 0.7 }}>
              {dischargeDate ? '전역일' : '복무 기간'}
            </div>
            <div style={{ fontSize: '18px', fontWeight: 800, marginTop: '2px' }}>
              {dischargeDate ? formatDateKr(dischargeDate) : `${totalServiceMonths}개월`}
            </div>
          </div>
        </div>

        {/* 진급 D-Day */}
        {nextPromotion && (
          <div style={{
            marginTop: 'var(--card-gap)', padding: 'var(--subcard-padding)', borderRadius: '10px',
            background: 'rgba(255,255,255,0.1)', display: 'flex',
            alignItems: 'center', justifyContent: 'space-between',
          }}>
            <span style={{ fontSize: '13px', opacity: 0.8 }}>
              🎖️ {nextPromotion.label} 진급까지
            </span>
            <span style={{ fontSize: '15px', fontWeight: 800 }}>
              D-{daysUntil(nextPromotion.date)} ({formatDateKr(nextPromotion.date)})
            </span>
          </div>
        )}

        {/* 계급별 월급 표 */}
        <div style={{ display: 'flex', gap: '6px', marginTop: 'var(--card-gap)' }}>
          {([1, 2, 3, 4] as RankLevel[]).map(r => (
            <div key={r} style={{
              flex: 1, textAlign: 'center', padding: '3px 2px', borderRadius: '10px',
              background: r === rankLevel ? 'rgba(251,191,36,0.15)' : 'rgba(255,255,255,0.05)',
              border: r === rankLevel ? '1.5px solid rgba(251,191,36,0.4)' : '1px solid rgba(255,255,255,0.06)',
              transition: 'all 0.3s',
            }}>
              <div style={{ fontSize: '11px', opacity: 0.7, marginBottom: '2px' }}>{RANK_LABELS[r]}</div>
              <div style={{ fontSize: '13px', fontWeight: 800 }}>{(SALARY_BY_RANK[r] / 10000).toFixed(0)}만</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── 월급 캘린더 (타임라인) ── */}
      <div style={{
        background: '#fff', borderRadius: '20px', padding: 'var(--card-padding)',
        boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
      }}>
        <h3 style={{ margin: '0 0 var(--card-gap)', fontSize: '17px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
          📅 월급 캘린더
        </h3>

        {monthlyEntries.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: 'var(--card-padding)', borderRadius: '12px', background: '#f8fafc',
            color: '#526075', fontSize: '15px',
          }}>마이페이지에서 입대일을 입력하면 월급 캘린더가 표시됩니다</div>
        ) : (
          <div ref={timelineRef} className="salary-calendar" aria-label="월별 급여" tabIndex={0}>
            {monthlyEntries.map((e, i) => {
              const now = new Date(koreaDate())
              const isCurrent = e.date.getUTCFullYear() === now.getUTCFullYear() && e.date.getUTCMonth() === now.getUTCMonth()
              const isPast = e.date < new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
              const isPromoMonth = i > 0 && monthlyEntries[i - 1].rank !== e.rank

              return (
                <div key={i} aria-current={isCurrent ? 'date' : undefined} className="salary-month" style={{
                  padding: '4px 2px', borderRadius: '12px', textAlign: 'center',
                  background: isCurrent ? `${RANK_COLORS[e.rank]}10` : isPast ? '#f8fafc' : '#fff',
                  border: isCurrent ? `2px solid ${RANK_COLORS[e.rank]}` : '1px solid #f1f5f9',
                  opacity: isPast && !isCurrent ? 0.6 : 1,
                  flexShrink: 0, transition: 'all 0.2s',
                  position: 'relative',
                }}>
                  {isPromoMonth && (
                    <div style={{
                      position: 'absolute', top: '-12px', left: '50%', transform: 'translateX(-50%)',
                      fontSize: '12px', background: RANK_COLORS[e.rank],
                      color: '#fff', padding: '1px 4px', borderRadius: '8px', fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}>🎉 진급</div>
                  )}
                  <div style={{ fontSize: '11px', color: '#526075', margin: '2px 0' }}>
                    {e.label}
                  </div>
                  <div style={{
                    width: '8px', height: '8px', borderRadius: '50%', margin: '0 auto 2px',
                    background: RANK_COLORS[e.rank],
                  }} />
                  <div style={{
                    fontSize: '12px', fontWeight: 700,
                    color: isCurrent ? RANK_COLORS[e.rank] : '#334155',
                  }}>
                    {(e.salary / 10000)}만
                  </div>
                  <div style={{ fontSize: '10px', color: '#526075', marginTop: '1px' }}>
                    {RANK_LABELS[e.rank]}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ── 적금 시뮬레이터 ── */}
      <div style={{
        background: '#fff', borderRadius: '20px', padding: 'var(--card-padding)',
        boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
      }}>
        <h3 style={{ margin: '0 0 4px', fontSize: '17px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
          🏦 장병내일준비적금 시뮬레이터
        </h3>
        <p style={{ margin: '0 0 4px', fontSize: '13px', color: '#64748b', wordBreak: 'keep-all', textWrap: 'balance' }}>
          전 기간 납입 가정 · 본인 원금 연 5% 단리 · 비과세 · 정부 100% 매칭
        </p>

        {/* 슬라이더 */}
        <div style={{ marginBottom: '4px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '4px' }}>
            <span style={{ fontSize: '14px', color: '#526075' }}>월 납입액</span>
            <span style={{ fontSize: '22px', fontWeight: 900, color: '#0f172a' }}>
              {(monthlyDeposit / 10000).toFixed(0)}만원
            </span>
          </div>
          <input
            type="range"
            min={SAVINGS.MIN_MONTHLY}
            max={SAVINGS.MAX_MONTHLY}
            step={SAVINGS.STEP}
            value={monthlyDeposit}
            onChange={e => setMonthlyDeposit(Number(e.target.value))}
            style={{
              width: '100%', height: '6px', appearance: 'none', WebkitAppearance: 'none',
              borderRadius: '3px', outline: 'none', cursor: 'pointer',
              background: `linear-gradient(to right, #6366f1 ${((monthlyDeposit - SAVINGS.MIN_MONTHLY) / (SAVINGS.MAX_MONTHLY - SAVINGS.MIN_MONTHLY)) * 100}%, #e2e8f0 0%)`,
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px' }}>
            <span style={{ fontSize: '11px', color: '#526075' }}>5만원</span>
            <span style={{ fontSize: '11px', color: '#526075' }}>55만원</span>
          </div>
        </div>

        {/* 도넛 차트 + 결과 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <div style={{ flexShrink: 0, width: 'clamp(112px, 32vw, 140px)', position: 'relative' }}>
            <svg width="100%" viewBox={`0 0 ${donutSize} ${donutSize}`}>
              {/* 원금 */}
              <circle cx={donutSize / 2} cy={donutSize / 2} r={donutRadius}
                fill="none" stroke="#6366f1" strokeWidth={donutStroke}
                strokeDasharray={`${donutCirc * principalPct} ${donutCirc * (1 - principalPct)}`}
                strokeDashoffset={0}
                transform={`rotate(-90 ${donutSize / 2} ${donutSize / 2})`}
                style={{ transition: 'all 0.5s ease' }}
              />
              {/* 매칭 */}
              <circle cx={donutSize / 2} cy={donutSize / 2} r={donutRadius}
                fill="none" stroke="#10b981" strokeWidth={donutStroke}
                strokeDasharray={`${donutCirc * matchingPct} ${donutCirc * (1 - matchingPct)}`}
                strokeDashoffset={-donutCirc * principalPct}
                transform={`rotate(-90 ${donutSize / 2} ${donutSize / 2})`}
                style={{ transition: 'all 0.5s ease' }}
              />
              {/* 이자 */}
              <circle cx={donutSize / 2} cy={donutSize / 2} r={donutRadius}
                fill="none" stroke="#f59e0b" strokeWidth={donutStroke}
                strokeDasharray={`${donutCirc * interestPct} ${donutCirc * (1 - interestPct)}`}
                strokeDashoffset={-donutCirc * (principalPct + matchingPct)}
                transform={`rotate(-90 ${donutSize / 2} ${donutSize / 2})`}
                style={{ transition: 'all 0.5s ease' }}
              />
              <text x={donutSize / 2} y={donutSize / 2 - 6} textAnchor="middle"
                fontSize="18" fontWeight="900" fill="#0f172a">만기 수령</text>
              <text x={donutSize / 2} y={donutSize / 2 + 12} textAnchor="middle"
                fontSize="20" fontWeight="900" fill="#6366f1">{formatWon(savingsResult.totalAmount)}원</text>
            </svg>
          </div>

          <div style={{ flex: '1 1 110px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--subcard-gap)' }}>
            {[
              { label: '내원금', value: savingsResult.totalPrincipal, color: '#6366f1' },
              { label: '정부매칭', value: savingsResult.matchingAmount, color: '#10b981' },
              { label: '이자(비과세)', value: savingsResult.interest, color: '#f59e0b' },
            ].map(item => (
              <div key={item.label} style={{
                display: 'flex', flexWrap: 'wrap', gap: '2px 4px', alignItems: 'center', justifyContent: 'space-between',
                padding: 'var(--subcard-padding)', borderRadius: '10px', background: '#f8fafc',
              }}>
                <span style={{ fontSize: '13px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px', wordBreak: 'keep-all' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: item.color, display: 'inline-block' }} />
                  {item.label}
                </span>
                <span style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a', whiteSpace: 'nowrap' }}>
                  {formatWonFull(item.value)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 총액 요약 */}
        <div style={{
          marginTop: 'var(--card-gap)', padding: 'var(--subcard-padding)', borderRadius: '14px',
          background: 'linear-gradient(135deg, #6366f110, #10b98110)',
          border: '1px solid #6366f120',
        }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ flex: '1 1 140px' }}>
              <div style={{ fontSize: '13px', color: '#64748b' }}>월 {(monthlyDeposit / 10000).toFixed(0)}만원 × {totalServiceMonths}개월 납입 시</div>
              <div style={{ fontSize: '12px', color: '#526075', marginTop: '2px' }}>
                정부 매칭 100% + 연 5% 이자 포함
              </div>
            </div>
            <div style={{ textAlign: 'right', marginLeft: 'auto', whiteSpace: 'nowrap' }}>
              <div style={{ fontSize: '22px', fontWeight: 900, color: '#6366f1' }}>
                {formatWonFull(savingsResult.totalAmount)}
              </div>
            </div>
          </div>
        </div>

        {/* 안내 */}
        <div style={{
          marginTop: 'var(--card-gap)', padding: 'var(--subcard-padding)', borderRadius: '10px',
          background: '#fffbeb', border: '1px solid #fef3c7',
          fontSize: '12px', color: '#92400e', lineHeight: 'var(--body-leading)',
        }}>
          실제 이자와 지원금은 가입 은행의 금리, 납입일, 만기 및 지원 요건에 따라 달라집니다.
        </div>
      </div>

    </div>
  )
}
