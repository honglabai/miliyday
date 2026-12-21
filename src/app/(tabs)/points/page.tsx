"use client"
import React, { useState, useEffect } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { getPoints, getPointHistory } from '@/lib/pointUtils'

const TYPE_LABELS: Record<string, { label: string; emoji: string }> = {
  signup_bonus: { label: '가입 보너스', emoji: '🎉' },
  invite_reward: { label: '초대 보상', emoji: '🤝' },
  post_reward: { label: '병영꿀팁 작성', emoji: '💡' },
  feed_reward: { label: '생활공유 작성', emoji: '📸' },
  purchase: { label: '장터 구매', emoji: '🛒' },
  coupon_exchange: { label: '쿠폰 교환', emoji: '🎫' },
}

export default function PointsPage() {
  const { user } = useAuth()
  const userId = user?.id
  const [points, setPoints] = useState(0)
  const [history, setHistory] = useState<Array<{
    id: string; amount: number; type: string; description: string; created_at: string
  }>>([])
  const [filter, setFilter] = useState<'all' | 'earned' | 'spent'>('all')
  const [loading, setLoading] = useState(true)

  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    if (!userId) return
    const load = async () => {
      setLoading(true)
      const [pts, hist] = await Promise.all([
        getPoints(userId),
        getPointHistory(userId, filter),
      ])
      if (!active) return
      setFailed(pts === null || hist === null)
      if (pts === null || hist === null) { setLoading(false); return }
      setPoints(pts)
      setHistory(hist)
      setLoading(false)
    }
    load()
    return () => { active = false }
  }, [userId, filter, attempt])

  if (user && failed) return <button disabled={loading} onClick={() => retry(n => n+1)}>포인트 조회 실패 · 다시 시도</button>
  if (user && loading) return <p>포인트 조회 중…</p>

  const formatDate = (iso: string) => {
    const d = new Date(iso)
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }

  if (!user) {
    return (
      <div className="mili-empty">
        로그인이 필요합니다
      </div>
    )
  }

  return (
    <div>
      <div className="mili-summary" style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)' }}>
        <h2 style={{ fontSize: '20px', fontWeight: 800 }}>💰 밀포인트</h2>
        <div className="mili-row">
          <span style={{ fontSize: '15px' }}>현재 보유 포인트</span>
          <div style={{ fontSize: '32px', fontWeight: 800, letterSpacing: '-0.02em' }}>
            {points.toLocaleString()}
            <span style={{ fontSize: '20px', fontWeight: 600, opacity: 0.8 }}>P</span>
          </div>
        </div>
        <div className="mili-divider" style={{ paddingTop: '5px', fontSize: '13px', lineHeight: 1.6 }}>
          <div>💡 꿀팁 작성: <strong>+50P</strong> (일 3회)</div>
          <div>📸 생활공유: <strong>+30P</strong> (일 3회)</div>
          <div>🤝 초대 가입: 초대자 <strong>+1,000P</strong> / 가입자 <strong>+2,000P</strong></div>
        </div>
      </div>

      {/* 필터 탭 */}
      <div className="mili-tabs">
        {([
          { key: 'all', label: '전체' },
          { key: 'earned', label: '적립' },
          { key: 'spent', label: '사용' },
        ] as const).map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* 포인트 내역 */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px', color: '#526075' }}>불러오는 중...</div>
      ) : history.length === 0 ? (
        <div className="mili-empty">
          <div style={{ fontSize: '40px', marginBottom: '12px' }}>📋</div>
          <div style={{ fontWeight: 700, color: '#64748b' }}>아직 내역이 없습니다</div>
          <div style={{ fontSize: '14px', marginTop: '4px' }}>활동하면 포인트가 쌓여요!</div>
        </div>
      ) : (
        <div className="mili-rows" style={{paddingInline: 'var(--mili-inset)'}}>
          {history.map(item => {
            const typeInfo = TYPE_LABELS[item.type] || { label: item.type, emoji: '💎' }
            const isPositive = item.amount > 0
            return (
              <div key={item.id} className="mili-entry">
                <span style={{fontSize: '20px'}}>{typeInfo.emoji}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                    {item.description || typeInfo.label}
                  </div>
                  <div style={{ fontSize: '12px', color: '#526075' }}>
                    {formatDate(item.created_at)}
                  </div>
                </div>
                <div style={{
                  fontSize: '17px', fontWeight: 800,
                  color: isPositive ? '#047857' : '#c53030',
                }}>
                  {isPositive ? '+' : ''}{item.amount.toLocaleString()}P
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
