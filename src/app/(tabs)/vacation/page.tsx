"use client"
import { calculateServiceTime, koreaDate } from '@/lib/serviceTime'
import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { SERVICE_MONTHS, type Branch } from '@/components/RankIcon'
import {
  VACATION_TYPES, type VacationType, type VacationRecord,
  loadVacationRecords, addVacationRecord, deleteVacationRecord,
  loadVacationBudgets, saveVacationBudgets,
  vacationTotals, nextVacationDDay, daysBetweenInclusive,
} from '@/lib/vacationUtils'

function formatDate(d: string) {
  const dt = new Date(d)
  return `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`
}

export default function VacationPage() {
  const { profile, user, connectedSoldier } = useAuth()
  
  const isSoldier = profile?.user_type === 'soldier'
  const targetUserId = isSoldier ? user?.id : connectedSoldier?.id
  const isShared = !!profile?.connected_soldier_id && !!connectedSoldier
  
  const branch = (isShared ? connectedSoldier?.branch : profile?.branch) as Branch || 'army'
  const enlistDate = (isShared ? connectedSoldier?.enlist_date : profile?.enlist_date) || ''
  const totalServiceMonths = SERVICE_MONTHS[branch]

  const dischargeDate = useMemo(() => {
    if (!enlistDate) return null
    return calculateServiceTime(enlistDate, totalServiceMonths, new Date()).dischargeDate
  }, [enlistDate, totalServiceMonths])

  const [records, setRecords] = useState<VacationRecord[]>([])
  const [budgets, setBudgets] = useState<Record<VacationType, number>>({
    regular: 24, reward: 0, consolation: 0, petition: 0, other: 0,
  })
  const [showForm, setShowForm] = useState(false)
  const [showBudgetEdit, setShowBudgetEdit] = useState(false)
  const [formType, setFormType] = useState<VacationType>('regular')
  const [formTitle, setFormTitle] = useState('')
  const [formStart, setFormStart] = useState('')
  const [formEnd, setFormEnd] = useState('')
  const [formMemo, setFormMemo] = useState('')
  const [activeTab, setActiveTab] = useState<'upcoming' | 'past'>('upcoming')
  const [saving, setSaving] = useState(false)

  const [draft, setDraft] = useState(budgets)
  const [loaded, setLoaded] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!targetUserId) return
    let active = true
    Promise.all([loadVacationRecords(targetUserId, isShared), loadVacationBudgets(targetUserId, branch, isShared)])
      .then(([recs, buds]) => {
        if (!active) return
        setRecords(recs)
        setBudgets(buds)
        setLoaded(targetUserId)
      }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [targetUserId, branch, attempt, isShared])

  const { used: usedDays, planned, booked } = vacationTotals(records)
  const nextDDay = nextVacationDDay(records)
  const totalUsed = Object.values(usedDays).reduce((a,b) => a+b, 0)
  const totalPlanned = Object.values(planned).reduce((a,b) => a+b, 0)
  const totalBudget = Object.values(budgets).reduce((a,b) => a+b, 0)
  const totalRemaining = totalBudget - totalUsed - totalPlanned
  const today = new Date(koreaDate())
  const invalid = formStart && formEnd && (formEnd < formStart ? '종료일은 시작일보다 빠를 수 없습니다.'
    : records.some(r => formEnd >= r.startDate && formStart <= r.endDate) ? '이미 등록한 휴가와 겹칩니다.' : '')
  const upcomingRecords = records.filter(r => new Date(r.endDate) >= today).sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
  const pastRecords = records.filter(r => new Date(r.endDate) < today).sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime())

  const handleAdd = useCallback(async () => {
    if (!formStart || !formEnd || invalid || saving || !isSoldier) return
    if (!user) { alert('로그인이 필요합니다. 마이페이지에서 로그인해주세요.'); return }
    setSaving(true)
    const days = daysBetweenInclusive(formStart, formEnd)
    const typeInfo = VACATION_TYPES.find(t => t.value === formType)!
    const newRecord = await addVacationRecord(user.id, {
      type: formType,
      title: formTitle || typeInfo.label,
      startDate: formStart,
      endDate: formEnd,
      days,
      memo: formMemo || undefined,
    })
    if (!newRecord) {
      setSaving(false)
      return alert('저장하지 못했습니다. 다시 시도해 주세요.')
    }
    if (newRecord) {
      setRecords(prev => [...prev, newRecord])
    }
    setShowForm(false)
    setFormTitle(''); setFormStart(''); setFormEnd(''); setFormMemo('')
    setSaving(false)
  }, [formType, formTitle, formStart, formEnd, formMemo, user, saving, invalid, isSoldier])

  const handleDelete = useCallback(async (id: string) => {
    if (!user || saving || !isSoldier) return
    setSaving(true)
    const success = await deleteVacationRecord(id, user.id)
    setSaving(false)
    if (success) setRecords(prev => prev.filter(r => r.id !== id))
    else alert('삭제하지 못했습니다. 다시 시도해 주세요.')
  }, [user, saving, isSoldier])

  const handleBudgetSave = async () => {
    if (!user || saving || !isSoldier) return
    if (Object.values(draft).some(v => !Number.isInteger(v) || v < 0 || v > 99)) return alert('0~99일을 입력해 주세요.')
    setSaving(true)
    const ok = await saveVacationBudgets(user.id, draft)
    setSaving(false)
    if (!ok) return alert('일수를 저장하지 못했습니다. 다시 시도해 주세요.')
    setBudgets(draft)
    setShowBudgetEdit(false)
  }

  if (!user) return <a className="mili-page mili-panel mili-message" href="/mypage">휴가를 기록하려면 체험을 종료하고 로그인해 주세요.</a>
  if (!targetUserId) return <a className="mili-page mili-panel mili-message" href="/mypage#connect">용사 연동 후 휴가 일정을 볼 수 있어요.</a>
  if (failed) return <button onClick={() => { setFailed(false); retry(n => n+1) }}>휴가 조회 실패 · 다시 시도</button>
  if (loaded !== targetUserId) return <p>휴가 조회 중…</p>

  // Progress bar values
  const progressPct = totalBudget > 0 ? Math.min(100, (totalUsed / totalBudget) * 100) : 0

  return (
    <div className="mili-page mili-cards">

      {/* ── 휴가 D-Day 배너 ── */}
      <div style={{
        background: 'linear-gradient(135deg, #059669, #10b981)',
        borderRadius: '20px', padding: 'var(--card-padding)', color: '#fff',
        boxShadow: '0 8px 24px rgba(5,150,105,0.3)',
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', top: '-15px', right: '-15px', width: '70px', height: '70px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)' }} />
        <div style={{ position: 'absolute', bottom: '-25px', left: '30px', width: '50px', height: '50px', borderRadius: '50%', background: 'rgba(255,255,255,0.06)' }} />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '22px' }}>🗓️</span>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>휴가 관리</h2>
            {isShared && (
              <span style={{ 
                background: 'rgba(255,255,255,0.2)', 
                padding: '2px 4px',
                borderRadius: '8px', 
                fontSize: '12px',
                fontWeight: 700 
              }}>연동됨</span>
            )}
          </div>
          {dischargeDate && (
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '12px', opacity: 0.8 }}>{isShared ? `${connectedSoldier?.nickname || '용사'}님 전역일` : '전역일'}</div>
              <div style={{ fontSize: '15px', fontWeight: 800 }}>{dischargeDate} 08:00</div>
            </div>
          )}
        </div>

        {nextDDay ? (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
            <div>
              <div style={{ fontSize: '12px', opacity: 0.8 }}>다음 휴가까지</div>
              <div style={{ fontSize: '36px', fontWeight: 900, lineHeight: 1.1 }}>{nextDDay.days ? 'D-' + nextDDay.days : '휴가 중'}</div>
            </div>
            <div style={{
              padding: 'var(--subcard-padding)', borderRadius: '12px',
              background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(8px)', flex: 1,
            }}>
              <div style={{ fontSize: '14px', fontWeight: 700 }}>{nextDDay.record.title}</div>
              <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '2px' }}>
                {formatDate(nextDDay.record.startDate)} ~ {formatDate(nextDDay.record.endDate)} ({nextDDay.record.days}일)
              </div>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: '16px', opacity: 0.9 }}>
            등록된 예정 휴가가 없습니다
          </div>
        )}

        {/* 전체 진행 바 */}
        <div style={{ marginTop: '4px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
            <span style={{ fontSize: '12px', opacity: 0.8 }}>사용 {totalUsed}일 · 예정 {totalPlanned}일 / 총 {totalBudget}일</span>
            <span style={{ fontSize: '12px', opacity: 0.8 }}>가용 {totalRemaining}일</span>
          </div>
          <div style={{ height: '8px', borderRadius: '4px', background: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
            <div style={{
              height: '100%', borderRadius: '4px', background: '#fff',
              width: `${progressPct}%`, transition: 'width 0.5s ease',
            }} />
          </div>
        </div>
      </div>

      {/* ── 종류별 잔여 현황 ── */}
      <div style={{
        background: '#fff', borderRadius: '20px', padding: 'var(--card-padding)',
        boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--card-gap)' }}>
          <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: '#0f172a' }}>종류별 현황</h3>
          {!isShared && (
            <button onClick={() => { setDraft(budgets); setShowBudgetEdit(!showBudgetEdit) }} style={{
              border: 'none', background: '#f1f5f9', padding: '3px 6px', borderRadius: '12px',
              fontSize: '13px', fontWeight: 600, color: '#64748b', cursor: 'pointer',
            }}>⚙️ 일수 설정</button>
          )}
        </div>

        <div className="mili-subcards">
          {VACATION_TYPES.map(t => {
            const total = budgets[t.value]
            const used = usedDays[t.value]
            const remaining = total - booked[t.value]
            if (total === 0 && booked[t.value] === 0) return null
            const pct = total > 0 ? Math.min(100, (used / total) * 100) : 0
            return (
              <div key={t.value} style={{
                display: 'flex', alignItems: 'center', gap: '6px',
                padding: 'var(--subcard-padding)', borderRadius: '12px', background: '#f8fafc',
              }}>
                <span style={{ fontSize: '18px', flexShrink: 0 }}>{t.emoji}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>{t.label}</span>
                    <span style={{ fontSize: '13px', color: remaining > 0 ? t.color : '#ef4444', fontWeight: 700 }}>
                      {remaining}일 남음
                    </span>
                  </div>
                  <div style={{ height: '5px', borderRadius: '3px', background: '#e2e8f0', overflow: 'hidden' }}>
                    <div style={{
                      height: '100%', borderRadius: '3px', background: t.color,
                      width: `${pct}%`, transition: 'width 0.4s ease',
                    }} />
                  </div>
                  <div style={{ fontSize: '11px', color: '#526075', marginTop: '2px' }}>
                    {used}일 사용 · {planned[t.value]}일 예정 / 총 {total}일
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* 일수 설정 패널 */}
        {showBudgetEdit && (
          <div style={{
            marginTop: 'var(--card-gap)', padding: 'var(--subcard-padding)', borderRadius: '14px',
            background: '#f8fafc', border: '1px solid #e2e8f0',
          }}>
            <div style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>
              💡 각 휴가 종류의 총 일수를 설정하세요
            </div>
            <div className="mili-subcards">
              {VACATION_TYPES.map(t => (
                <div key={t.value} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '15px', minWidth: '80px' }}>{t.emoji} {t.label}</span>
                  <input
                    type="number" min={0} max={99}
                    value={draft[t.value]}
                    onChange={e => setDraft({ ...draft, [t.value]: Math.max(0, Number(e.target.value)) })}
                    style={{
                      flex: 1, padding: '4px 5px', borderRadius: '8px', border: '1px solid #e2e8f0',
                      fontSize: '16px', fontWeight: 700, textAlign: 'center', outline: 'none',
                    }}
                  />
                  <span style={{ fontSize: '13px', color: '#526075' }}>일</span>
                </div>
              ))}
            </div>
            <button disabled={saving} onClick={handleBudgetSave} style={{
              marginTop: '4px', width: '100%', padding: '5px', borderRadius: '10px',
              border: 'none', background: '#10b981', color: '#fff',
              fontSize: '15px', fontWeight: 700, cursor: 'pointer',
            }}>저장</button>
          </div>
        )}
      </div>

      {/* ── 휴가 등록 버튼 ── */}
      {!isShared && (
        <button aria-expanded={showForm} onClick={() => setShowForm(!showForm)} style={{
          width: '100%', padding: 'var(--subcard-padding)', borderRadius: '14px', border: 'none',
          background: showForm ? '#f1f5f9' : 'linear-gradient(135deg, #059669, #10b981)',
          color: showForm ? '#64748b' : '#fff',
          fontSize: '16px', fontWeight: 700, cursor: 'pointer',
          boxShadow: showForm ? 'none' : '0 4px 12px rgba(16,185,129,0.3)',
          transition: 'all 0.3s',
        }}>
          {showForm ? '✕ 취소' : '➕ 휴가 등록하기'}
        </button>
      )}

      {/* ── 휴가 등록 폼 ── */}
      {showForm && (
        <div style={{
          background: '#fff', borderRadius: '20px', padding: 'var(--card-padding)',
          boxShadow: '0 4px 16px rgba(0,0,0,0.06)', border: '1px solid #e2e8f0',
        }}>
          <h3 style={{ margin: '0 0 4px', fontSize: '17px', fontWeight: 700, color: '#0f172a' }}>
            🗓️ 휴가 등록
          </h3>

          {/* 종류 선택 */}
          <div style={{ display: 'flex', gap: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
            {VACATION_TYPES.map(t => (
              <button key={t.value} onClick={() => setFormType(t.value)} style={{
                padding: 'var(--subcard-padding)', borderRadius: '12px', border: 'none',
                background: formType === t.value ? t.color : '#f1f5f9',
                color: formType === t.value ? '#fff' : '#64748b',
                fontSize: '13px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s',
              }}>{t.emoji} {t.label}</button>
            ))}
          </div>

          {/* 제목 */}
          <input value={formTitle} onChange={e => setFormTitle(e.target.value)}
            placeholder="제목 (예: 첫 정기휴가)" style={{
              width: '100%', padding: '5px 6px', borderRadius: '10px',
              border: '1px solid #e2e8f0', fontSize: '16px', marginBottom: '4px',
              outline: 'none', boxSizing: 'border-box',
            }} />

          {/* 날짜 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '4px' }}>
            <div>
              <label style={{ fontSize: '12px', color: '#526075', marginBottom: '4px', display: 'block' }}>시작일</label>
              <input type="date" value={formStart} onChange={e => setFormStart(e.target.value)} style={{
                width: '100%', padding: '4px 5px', borderRadius: '10px',
                border: '1px solid #e2e8f0', fontSize: '16px', outline: 'none', boxSizing: 'border-box',
              }} />
            </div>
            <div>
              <label style={{ fontSize: '12px', color: '#526075', marginBottom: '4px', display: 'block' }}>종료일</label>
              <input type="date" value={formEnd} onChange={e => setFormEnd(e.target.value)} style={{
                width: '100%', padding: '4px 5px', borderRadius: '10px',
                border: '1px solid #e2e8f0', fontSize: '16px', outline: 'none', boxSizing: 'border-box',
              }} />
            </div>
          </div>
          {formStart && formEnd && (
            <div style={{ fontSize: '14px', color: '#10b981', fontWeight: 700, marginBottom: '4px' }}>
              📅 총 {daysBetweenInclusive(formStart, formEnd)}일
            </div>
          )}

          {/* 메모 */}
          <input value={formMemo} onChange={e => setFormMemo(e.target.value)}
            placeholder="메모 (선택)" style={{
              width: '100%', padding: '5px 6px', borderRadius: '10px',
              border: '1px solid #e2e8f0', fontSize: '16px', marginBottom: '4px',
              outline: 'none', boxSizing: 'border-box',
            }} />

          {invalid && <p role="alert">{invalid}</p>}
          <button onClick={handleAdd} disabled={!!invalid || !formStart || !formEnd || saving} style={{
            width: '100%', padding: '6px', borderRadius: '12px', border: 'none',
            background: formStart && formEnd && !saving ? '#10b981' : '#e2e8f0',
            color: formStart && formEnd && !saving ? '#fff' : '#9ca3af',
            fontSize: '16px', fontWeight: 700, cursor: formStart && formEnd && !saving ? 'pointer' : 'default',
            transition: 'all 0.2s',
          }}>{saving ? '저장 중...' : '등록하기'}</button>
        </div>
      )}

      {/* ── 휴가 기록 목록 ── */}
      <div style={{
        background: '#fff', borderRadius: '20px', padding: 'var(--card-padding)',
        boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
      }}>
        {/* 탭 */}
        <div style={{ display: 'flex', gap: '4px', marginBottom: 'var(--card-gap)', background: '#f1f5f9', borderRadius: '10px', padding: '3px' }}>
          {[
            { key: 'upcoming' as const, label: `예정 (${upcomingRecords.length})` },
            { key: 'past' as const, label: `사용 완료 (${pastRecords.length})` },
          ].map(tab => (
            <button key={tab.key} aria-pressed={activeTab === tab.key} onClick={() => setActiveTab(tab.key)} style={{
              flex: 1, padding: '4px', borderRadius: '8px', border: 'none',
              background: activeTab === tab.key ? '#fff' : 'transparent',
              color: activeTab === tab.key ? '#0f172a' : '#9ca3af',
              fontSize: '14px', fontWeight: 700, cursor: 'pointer',
              boxShadow: activeTab === tab.key ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.2s',
            }}>{tab.label}</button>
          ))}
        </div>

        {/* 목록 */}
        {(activeTab === 'upcoming' ? upcomingRecords : pastRecords).length === 0 ? (
          <div style={{
            textAlign: 'center', padding: 'var(--card-padding)', borderRadius: '12px', background: '#f8fafc',
            color: '#526075', fontSize: '15px',
          }}>
            {activeTab === 'upcoming' ? isShared ? '예정된 휴가가 없습니다' : '예정된 휴가가 없습니다. 위의 휴가 등록하기를 눌러 주세요.' : '아직 사용한 휴가가 없습니다'}
          </div>
        ) : (
          <div className="mili-subcards">
            {(activeTab === 'upcoming' ? upcomingRecords : pastRecords).map(r => {
              const typeInfo = VACATION_TYPES.find(t => t.value === r.type)!
              const startDate = new Date(r.startDate)
              const isOngoing = startDate <= today && new Date(r.endDate) >= today
              return (
                <div key={r.id} style={{
                  display: 'flex', alignItems: 'center', gap: '6px',
                  padding: '2px 5px', borderRadius: '14px',
                  background: isOngoing ? `${typeInfo.color}08` : '#f8fafc',
                  border: isOngoing ? `1.5px solid ${typeInfo.color}30` : '1px solid #f1f5f9',
                  transition: 'all 0.2s',
                }}>
                  <div style={{
                    width: '40px', height: '40px', borderRadius: '12px',
                    background: `${typeInfo.color}15`, display: 'flex',
                    alignItems: 'center', justifyContent: 'center', fontSize: '20px', flexShrink: 0,
                  }}>{typeInfo.emoji}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>{r.title}</span>
                      {isOngoing && (
                        <span style={{
                          fontSize: '11px', fontWeight: 700, padding: '2px 4px', borderRadius: '6px',
                          background: typeInfo.color, color: '#fff',
                        }}>진행중</span>
                      )}
                    </div>
                    <div style={{ fontSize: '13px', color: '#64748b', marginTop: '2px' }}>
                      {formatDate(r.startDate)} ~ {formatDate(r.endDate)} · {r.days}일
                    </div>
                    {r.memo && <div style={{ fontSize: '12px', color: '#526075', marginTop: '1px' }}>{r.memo}</div>}
                  </div>
                  {!isShared && (
                    <button aria-label={r.title + ' 삭제'} onClick={() => handleDelete(r.id)} style={{
                      border: 'none', background: 'none', fontSize: '18px', cursor: 'pointer',
                      color: '#64748b', padding: '3px', flexShrink: 0,
                    }}>✕</button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

    </div>
  )
}
