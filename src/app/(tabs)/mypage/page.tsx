"use client"
import { SITE_URL } from '@/constants/site'
import { useModal } from '@/lib/useModal'
import React, { useState, useEffect, useMemo, useRef } from 'react'
import RankIcon, { RANKS, BRANCHES, SERVICE_MONTHS, type Branch, type RankLevel } from '@/components/RankIcon'
import { calcAutoRank, RANK_LABELS, getPromotionDates } from '@/lib/rankUtils'
import { getPoints, getMyInviteCode, getInviteStats } from '@/lib/pointUtils'
import { createClient } from '@/lib/supabase'
import {
  searchSoldierByNickname, sendConnectionRequest,
  getReceivedRequests, getSentRequests, getConnectedUsers,
  acceptConnectionRequest, rejectConnectionRequest, disconnectSoldier,
  type ConnectionRequest, type SoldierSearchResult
} from '@/lib/connectionUtils'
import type { PostRow } from '@/types/database'

/** 마이페이지 목록 쿼리가 실제로 select 하는 게시글 컬럼만 추린 타입. */
type PostSummary = Pick<
  PostRow,
  'id' | 'title' | 'body' | 'category' | 'board_type' | 'created_at' | 'likes_count' | 'comments_count'
>

/**
 * post_bookmarks 조인 결과.
 * PostgREST 는 다대일 임베드를 객체로 돌려주지만 supabase-js 타입 추론은 배열로 잡는다.
 * 둘 다 허용하고 아래 firstPost() 로 정규화한다. RLS 로 가려지면 null 이다.
 */
interface BookmarkRow {
  post_id: string
  posts: PostSummary | PostSummary[] | null
}

function firstPost(posts: BookmarkRow['posts']): PostSummary | null {
  if (!posts) return null
  return Array.isArray(posts) ? (posts[0] ?? null) : posts
}

function formatDate(d: Date) {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

import { useRouter } from 'next/navigation'
import { useAuth, type MiliProfile } from '@/components/AuthProvider'
import { TERMS_OF_SERVICE, PRIVACY_POLICY } from '@/constants/legal'

export default function MyPage() {
  const router = useRouter()
  const [showRankEdit, setShowRankEdit] = useState(false)
  const [showInfoEdit, setShowInfoEdit] = useState(false)
  const [showWithdrawalModal, setShowWithdrawalModal] = useState(false)
  const [withdrawalStep, setWithdrawalStep] = useState(1)
  const [withdrawalReason, setWithdrawalReason] = useState('')
  const { user, profile, signOut, updateProfile, deleteAccount, isGuest, connectedSoldier, refreshProfile, refreshPendingRequests } = useAuth()
  const isSoldier = profile?.user_type === 'soldier'
  const [myPoints, setMyPoints] = useState<number | null>(null)
  const [myInviteCode, setMyInviteCode] = useState('')
  const [inviteCount, setInviteCount] = useState(0)
  const [codeCopied, setCodeCopied] = useState(false)

  const [myPosts, setMyPosts] = useState<PostSummary[]>([])
  const [bookmarkedPosts, setBookmarkedPosts] = useState<PostSummary[]>([])
  const [activeTab, setActiveTab] = useState<'info' | 'myPosts' | 'bookmarks'>('info')
  const [legalModal, setLegalModal] = useState<{ show: boolean, title: string, content: string }>({ show: false, title: '', content: '' })

  // --- Connection state ---
  const [searchNickname, setSearchNickname] = useState('')
  const [searchResults, setSearchResults] = useState<SoldierSearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchDone, setSearchDone] = useState(false)
  const [requestMessage, setRequestMessage] = useState('')
  const [sendingRequest, setSendingRequest] = useState(false)
  const [receivedRequests, setReceivedRequests] = useState<ConnectionRequest[]>([])
  const [sentRequests, setSentRequests] = useState<ConnectionRequest[]>([])
  const [connectedUsers, setConnectedUsers] = useState<Array<{ id: string, nickname: string | null, display_name: string | null, avatar_url: string | null, user_type: string, relationship: string | null }>>([]);

  // Editing state for profile
  const [editName, setEditName] = useState('')
  const [editBranch, setEditBranch] = useState<Branch>('army')
  const [editEnlistDate, setEditEnlistDate] = useState('')
  const [editNickname, setEditNickname] = useState('')
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const handleSignOut = async () => {
    if (confirm('로그아웃 하시겠습니까?')) {
      await signOut()
      router.replace('/onboarding')
    }
  }

  const name = profile?.display_name || ''
  const nickname = profile?.nickname || ''
  const avatarUrl = profile?.avatar_url || ''
  const displayName = nickname || name
  const branch = (profile?.branch as Branch) || 'army'
  const enlistDate = profile?.enlist_date || ''
  const rank = (profile?.rank_level as RankLevel) || 1
  const nicknameUpdatedAt = profile?.nickname_updated_at || null

  const openEditor = () => {
    setEditName(name)
    setEditBranch(branch)
    setEditEnlistDate(enlistDate)
    setEditNickname(nickname)
    setShowInfoEdit(true)
  }

  const canEditNickname = useMemo(() => {
    if (!nicknameUpdatedAt) return true
    const lastUpdate = new Date(nicknameUpdatedAt)
    // 첫 렌더에는 profile 이 null 이라 위에서 반환되므로 하이드레이션 불일치가 없다.
    // 반면 시각을 마운트 시점으로 고정하면 닉네임 저장 직후 남은 일수가 하루 어긋난다.
    const daysSince = (Date.now() - lastUpdate.getTime()) / (1000 * 60 * 60 * 24)
    return daysSince >= 30
  }, [nicknameUpdatedAt])

  const daysUntilNicknameEdit = useMemo(() => {
    if (!nicknameUpdatedAt) return 0
    const lastUpdate = new Date(nicknameUpdatedAt)
    const nextAllowed = new Date(lastUpdate.getTime() + 30 * 24 * 60 * 60 * 1000)
    // 마운트 시각으로 고정하면 저장 직후 "30일 후"가 "31일 후"로 표시되어 보이는 값이 달라진다.
    return Math.max(0, Math.ceil((nextAllowed.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
  }, [nicknameUpdatedAt])

  const handleSaveInfo = async () => {
    const updates: Partial<MiliProfile> = {
      display_name: editName,
    }
    if (isSoldier) {
      updates.branch = editBranch
      updates.enlist_date = editEnlistDate || null
    }
    // 닉네임 변경 체크 (30일 제한)
    if (editNickname !== nickname) {
      const trimmedNickname = editNickname.trim();
      if (/(관리자|운영자|admin|공식|official)/i.test(trimmedNickname.replace(/\s/g, ''))) {
        alert('사용할 수 없는 닉네임입니다.');
        return;
      }
      if (!canEditNickname) {
        alert(`닉네임은 ${daysUntilNicknameEdit}일 후에 변경할 수 있습니다.`)
        return
      }
      if (!trimmedNickname) return alert('공개 닉네임을 입력해 주세요.')
      updates.nickname = trimmedNickname
      updates.nickname_updated_at = new Date().toISOString()
    }
    if (user) {
      const { error } = await createClient().from('profiles').update(updates).eq('id', user.id).select('id').single()
      if (error) return alert('저장하지 못했습니다. 입력을 확인하고 다시 시도해 주세요.')
    }
    updateProfile(updates)
    setShowInfoEdit(false)
  }

  // 아바타 압축 + 업로드
  const compressAvatar = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = (e) => {
        const img = new Image()
        img.onload = () => {
          const canvas = document.createElement('canvas')
          canvas.width = 64
          canvas.height = 64
          const ctx = canvas.getContext('2d')!
          ctx.drawImage(img, 0, 0, 64, 64)
          resolve(canvas.toDataURL('image/webp', 0.7))
        }
        img.onerror = reject
        img.src = e.target?.result as string
      }
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
  }

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !user) return
    try {
      const compressed = await compressAvatar(file)
      const supabase = createClient()
      await supabase.from('profiles').update({ avatar_url: compressed }).eq('id', user.id).select('id').single().throwOnError()
      updateProfile({ avatar_url: compressed })
      // Trigger re-fetch
      const { data } = await supabase.from('profiles').select('id, email, display_name, branch, rank_level, enlist_date, nickname, avatar_url, nickname_updated_at, connected_soldier_id').eq('id', user.id).single()
      if (data) updateProfile(data as Partial<MiliProfile>)
    } catch {
      alert('사진 업로드에 실패했습니다.')
    }
  }

  const connectedRank = connectedSoldier?.enlist_date && connectedSoldier.branch
    ? calcAutoRank(connectedSoldier.enlist_date, connectedSoldier.branch as Branch)
    : (connectedSoldier?.rank_level || 1) as RankLevel
  const rankOverride = profile?.rankOverride
  useEffect(() => {
    if (window.location.hash === '#edit') document.getElementById('edit')?.click()
  }, [])

  const [deleting, setDeleting] = useState(false)
  useModal(showWithdrawalModal, setShowWithdrawalModal, deleting)
  const handleWithdrawal = async () => {
    if (deleting) return
    if (isGuest) {
      // For guests, just sign out and clear etc.
      await signOut()
      router.replace('/onboarding')
      return
    }

    try {
      setDeleting(true)
      await deleteAccount()
      alert('탈퇴가 완료되었습니다. 그동안 이용해 주셔서 감사합니다.')
      router.replace('/onboarding')
    } catch (error) {
      alert(error instanceof Error ? error.message : '탈퇴 처리 중 오류가 발생했습니다.')
    } finally {
      setDeleting(false)
    }
  }

  const withdrawalReasons = [
    '앱이 기대했던 것과 달라요',
    '원하는 혜택이나 정보가 부족해요',
    '사용 방법이 너무 어렵고 불편해요',
    '알림이 너무 자주 와서 부담스러워요',
    '전역 등으로 인해 더 이상 필요하지 않아요',
    '기타'
  ]

  const handleRankOverride = (newRank: number | null) => {
    updateProfile({ rankOverride: newRank })
  }

  // Auto-calculate rank
  const autoRank = useMemo(() => {
    return enlistDate ? calcAutoRank(enlistDate, branch) : rank
  }, [enlistDate, branch, rank])

  const activeRank = rankOverride ?? autoRank

  const currentRank = RANKS.find(r => r.value === activeRank)!
  const currentBranch = BRANCHES.find(b => b.value === branch)!
  const accentColor = { army: '#2d5016', navy: '#1a365d', airforce: '#4a1d96', marines: '#991b1b', katusa: '#967117' }[branch]
  const promotionDates = useMemo(() => getPromotionDates(enlistDate, branch), [enlistDate, branch])

  // Fetch MiliPoint data and Posts data
  useEffect(() => {
    if (!user) return
    const fetchPointData = async () => {
      const [pts, code, stats] = await Promise.all([
        getPoints(user.id),
        getMyInviteCode(user.id),
        getInviteStats(user.id),
      ])
      setMyPoints(pts)
      setMyInviteCode(code)
      setInviteCount(stats.count)
    }
    const fetchMyPostsData = async () => {
      const supabase = createClient()
      const { data: mPosts } = await supabase
        .from('posts')
        .select('id, title, body, category, board_type, created_at, likes_count, comments_count')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
      if (mPosts) setMyPosts(mPosts)

      const { data: bPosts } = await supabase
        .from('post_bookmarks')
        .select('post_id, posts(id, title, body, category, board_type, created_at, likes_count, comments_count)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
      if (bPosts) {
        setBookmarkedPosts(
          (bPosts as unknown as BookmarkRow[])
            .map(b => firstPost(b.posts))
            .filter((p): p is PostSummary => Boolean(p))
        )
      }
    }
    fetchPointData()
    fetchMyPostsData()
  }, [user])

  // Load connection data
  useEffect(() => {
    if (!user) return
    const loadConnectionData = async () => {
      if (isSoldier) {
        const [reqs, connected] = await Promise.all([
          getReceivedRequests(user.id),
          getConnectedUsers(user.id),
        ])
        setReceivedRequests(reqs)
        setConnectedUsers(connected)
      } else {
        const sent = await getSentRequests(user.id)
        setSentRequests(sent)
      }
    }
    loadConnectionData()
  }, [user, isSoldier])

  // Connection handlers
  const handleSearchSoldier = async () => {
    if (!searchNickname.trim()) return
    setSearching(true)
    setSearchDone(false)
    const results = await searchSoldierByNickname(searchNickname)
    // Filter out self
    setSearchResults(results.filter(r => r.id !== user?.id))
    setSearching(false)
    setSearchDone(true)
  }

  const handleSendRequest = async (soldierId: string) => {
    if (!user) return
    setSendingRequest(true)
    const result = await sendConnectionRequest(user.id, soldierId, requestMessage)
    if (result.success) {
      alert('🎖️ 연동 신청을 보냈습니다! 용사가 수락하면 연동됩니다.')
      setSearchResults([])
      setSearchNickname('')
      setRequestMessage('')
      setSearchDone(false)
      // Refresh sent requests
      const sent = await getSentRequests(user.id)
      setSentRequests(sent)
    } else {
      alert(result.error || '신청 중 오류가 발생했습니다.')
    }
    setSendingRequest(false)
  }

  const handleAcceptRequest = async (requestId: string) => {
    if (!user) return
    const result = await acceptConnectionRequest(requestId, user.id)
    if (result.success) {
      alert('✅ 연동을 수락했습니다!')
      setReceivedRequests(prev => prev.filter(r => r.id !== requestId))
      const connected = await getConnectedUsers(user.id)
      setConnectedUsers(connected)
      await refreshPendingRequests()
    } else {
      alert(result.error || '수락 중 오류가 발생했습니다.')
    }
  }

  const handleRejectRequest = async (requestId: string) => {
    if (!user) return
    if (!confirm('연동 신청을 거절하시겠습니까?')) return
    const result = await rejectConnectionRequest(requestId, user.id)
    if (result.success) {
      setReceivedRequests(prev => prev.filter(r => r.id !== requestId))
      await refreshPendingRequests()
    } else {
      alert(result.error || '거절 중 오류가 발생했습니다.')
    }
  }

  const handleDisconnect = async () => {
    if (!user) return
    if (!confirm('연동을 해제하시겠습니까? 복무현황/휴가 정보 공유가 중단됩니다.')) return
    const result = await disconnectSoldier(user.id)
    if (result.success) {
      await refreshProfile()
      alert('연동이 해제되었습니다.')
    } else {
      alert(result.error || '해제 중 오류가 발생했습니다.')
    }
  }

  const handleCopyInviteCode = async () => {
    if (!myInviteCode) return
    try {
      await navigator.clipboard.writeText(myInviteCode)
      setCodeCopied(true)
      setTimeout(() => setCodeCopied(false), 2000)
    } catch {
      alert(myInviteCode)
    }
  }

  const handleShareInvite = async () => {
    const shareUrl = `${SITE_URL}/onboarding?invite=${encodeURIComponent(myInviteCode)}`
    const shareData = {
      title: '슬기로운 병영생활 초대',
      text: `슬기로운 병영생활 앱에 가입하면 2,000P 보너스! 초대코드: ${myInviteCode}`,
      url: shareUrl,
    }
    if (navigator.share) {
      try { await navigator.share(shareData) } catch { /* user cancelled */ }
    } else {
      await navigator.clipboard.writeText(`${shareData.text}\n${shareUrl}`)
      alert('초대 링크가 클립보드에 복사되었습니다!')
    }
  }

  const MENU_ITEMS = [
    { icon: '💰', label: '포인트 내역', desc: '적립/사용 내역 확인', href: '/points' },
    { icon: '📜', label: '이용약관', desc: '서비스 이용약관 확인', action: () => setLegalModal({ show: true, title: '이용약관', content: TERMS_OF_SERVICE }) },
    { icon: '🛡️', label: '개인정보', desc: '개인정보 처리방침 확인', action: () => setLegalModal({ show: true, title: '개인정보 처리방침', content: PRIVACY_POLICY }) },
    { icon: 'ℹ️', label: '앱 정보', desc: '슬기로운 병영생활 v0.1' },
  ]

  const handleMarketingToggle = async (agreed: boolean) => {
    if (!user) return
    const updates = {
      marketing_agreed: agreed,
      marketing_agreed_at: agreed ? new Date().toISOString() : null
    }
    const supabase = createClient()
    const { error } = await supabase.from('profiles').update(updates).eq('id', user.id)
    if (!error) {
      updateProfile(updates)
    } else {
      alert('설정 변경에 실패했습니다.')
    }
  }

  return (
    <div style={{ maxWidth: '480px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* 프로필 카드 */}
      <div style={{
        background: `linear-gradient(135deg, ${accentColor}, ${accentColor}cc)`,
        borderRadius: '20px', padding: '12px', color: '#fff',
        boxShadow: `0 8px 24px ${accentColor}40`,
        position: 'relative',
      }}>
        {/* 정보 수정 버튼 */}
        <button
          id="edit" onClick={openEditor}
          style={{
            position: 'absolute', top: '8px', right: '8px',
            border: 'none', background: 'rgba(255,255,255,0.2)',
            width: '32px', height: '32px', borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', color: '#fff', fontSize: '14px',
          }}
        >
          ⚙️
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          <div
            onClick={() => avatarInputRef.current?.click()}
            style={{
              width: '56px', height: '56px', flexShrink: 0, borderRadius: '50%',
              background: 'rgba(255,255,255,0.2)', display: 'flex',
              alignItems: 'center', justifyContent: 'center',
              backdropFilter: 'blur(8px)', cursor: 'pointer',
              overflow: 'hidden', position: 'relative',
            }}
          >
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <RankIcon level={activeRank as RankLevel} branch={branch} size={32} />
            )}
            <div style={{
              position: 'absolute', bottom: 0, left: 0, right: 0,
              background: 'rgba(0,0,0,0.4)', fontSize: '10px',
              textAlign: 'center', padding: '1px', color: '#fff',
            }}>📷</div>
          </div>
          <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarChange} style={{ display: 'none' }} />
          <div style={{ flex: 1, minWidth: 0, paddingRight: '32px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px' }}>
              <div style={{ fontSize: '20px', fontWeight: 800, minWidth: 0, overflowWrap: 'anywhere' }}>
                {displayName || '이름을 입력하세요'}
              </div>
              <span style={{
                fontSize: '12px', fontWeight: 700,
                padding: '2px 4px', borderRadius: '8px',
                background: 'rgba(255,255,255,0.2)', color: '#fff', flexShrink: 0, whiteSpace: 'nowrap',
              }}>
                {isSoldier ? '🎖️ 현역병' : profile?.user_type === 'girlfriend' ? '💝 여자친구' : profile?.user_type === 'family' ? '🏠 가족' : '🤝 친구'}
              </span>
            </div>
            {nickname && name && nickname !== name && (
              <div style={{ fontSize: '13px', opacity: 0.7 }}>{name}</div>
            )}
            <div style={{ fontSize: '15px', opacity: 0.85, marginTop: '2px' }}>
              {isSoldier ? `${currentBranch.label} · ${currentRank.label}` : (profile?.relationship || '지인')}
            </div>
          </div>
        </div>

        {isSoldier ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div style={{
              padding: '5px 6px', borderRadius: '12px',
              background: 'rgba(255,255,255,0.15)',
            }}>
              <div style={{ fontSize: '12px', opacity: 0.7 }}>입대일</div>
              <div style={{ fontSize: '16px', fontWeight: 700, marginTop: '2px' }}>
                {enlistDate || '미입력'}
              </div>
            </div>
            <div style={{
              padding: '5px 6px', borderRadius: '12px',
              background: 'rgba(255,255,255,0.15)',
            }}>
              <div style={{ fontSize: '12px', opacity: 0.7 }}>복무기간</div>
              <div style={{ fontSize: '16px', fontWeight: 700, marginTop: '2px' }}>
                {SERVICE_MONTHS[branch]}개월
              </div>
            </div>
          </div>
        ) : connectedSoldier ? (
          <div style={{
            padding: '6px', borderRadius: '12px',
            background: 'rgba(255,255,255,0.15)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between'
          }}>
            <div>
              <div style={{ fontSize: '12px', opacity: 0.7 }}>연동된 용사</div>
              <div style={{ fontSize: '16px', fontWeight: 700 }}>
                {connectedSoldier.nickname || connectedSoldier.display_name}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '12px', opacity: 0.7 }}>군종/계급</div>
                <div style={{ fontSize: '14px', fontWeight: 700 }}>
                  {BRANCHES.find(b => b.value === connectedSoldier.branch)?.label} · {RANK_LABELS[connectedRank]}
                </div>
              </div>
              <button onClick={handleDisconnect} style={{
                border: 'none', background: 'rgba(255,255,255,0.2)',
                color: '#fff', fontSize: '12px', fontWeight: 700,
                padding: '3px 4px', borderRadius: '8px', cursor: 'pointer',
              }}>해제</button>
            </div>
          </div>
        ) : (
          <div style={{
            padding: '5px', borderRadius: '12px',
            background: 'rgba(255,255,255,0.1)', fontSize: '14px', textAlign: 'center'
          }}>
            연동된 용사가 없습니다. 용사 닉네임으로 연동을 신청하세요.
          </div>
        )}
      </div>

      {/* ── 내 정보 수정 모달 ── */}
      {showInfoEdit && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100,
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '10px',
        }}>
          <div style={{
            background: '#fff', borderRadius: '24px', width: '100%', maxWidth: '400px',
            padding: '12px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
          }}>
            <h3 style={{ margin: '0 0 20px', fontSize: '20px', fontWeight: 800, color: '#0f172a' }}>내 정보 수정</h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ fontSize: '14px', fontWeight: 700, color: '#64748b', marginBottom: '6px', display: 'block' }}>이름</label>
                <input
                  type="text" value={editName} onChange={e => setEditName(e.target.value)}
                  style={{ width: '100%', padding: '6px', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '16px', outline: 'none' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '14px', fontWeight: 700, color: '#64748b', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  닉네임
                  {!canEditNickname && <span style={{ fontSize: '12px', color: '#ef4444', fontWeight: 600 }}>({daysUntilNicknameEdit}일 후 변경 가능)</span>}
                </label>
                <input
                  type="text" value={editNickname}
                  onChange={e => canEditNickname && setEditNickname(e.target.value)}
                  disabled={!canEditNickname}
                  placeholder="닉네임을 입력하세요"
                  style={{
                    width: '100%', padding: '6px', borderRadius: '12px', border: '1px solid #e2e8f0',
                    fontSize: '16px', outline: 'none',
                    opacity: canEditNickname ? 1 : 0.5,
                    background: canEditNickname ? '#fff' : '#f8fafc',
                  }}
                />
                <div style={{ fontSize: '12px', color: '#526075', marginTop: '4px' }}>닉네임은 30일에 1번만 변경할 수 있습니다</div>
              </div>

              {isSoldier && (
                <>
                  <div>
                    <label style={{ fontSize: '14px', fontWeight: 700, color: '#64748b', marginBottom: '6px', display: 'block' }}>병종</label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                      {BRANCHES.map(b => (
                        <button
                          key={b.value}
                          onClick={() => setEditBranch(b.value as Branch)}
                          style={{
                            padding: '5px', borderRadius: '10px', fontSize: '15px', fontWeight: 600,
                            border: `2px solid ${editBranch === b.value ? accentColor : '#f1f5f9'}`,
                            background: editBranch === b.value ? `${accentColor}10` : '#fff',
                            color: editBranch === b.value ? accentColor : '#64748b',
                            cursor: 'pointer',
                          }}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '14px', fontWeight: 700, color: '#64748b', marginBottom: '6px', display: 'block' }}>입대일</label>
                    <input
                      type="date" value={editEnlistDate} onChange={e => setEditEnlistDate(e.target.value)}
                      style={{ width: '100%', padding: '6px', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '16px', outline: 'none', colorScheme: 'light' }}
                    />
                  </div>
                </>
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '24px' }}>
              <button
                onClick={() => setShowInfoEdit(false)}
                style={{ flex: 1, padding: '7px', borderRadius: '14px', border: 'none', background: '#f1f5f9', color: '#64748b', fontSize: '16px', fontWeight: 700, cursor: 'pointer' }}
              >
                취소
              </button>
              <button
                onClick={handleSaveInfo}
                style={{ flex: 1, padding: '7px', borderRadius: '14px', border: 'none', background: accentColor, color: '#fff', fontSize: '16px', fontWeight: 700, cursor: 'pointer' }}
              >
                저장하기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 계급/복무기간 카드 ── */}
      {isSoldier && (
        <div style={{
          background: '#fff', borderRadius: '20px', padding: '10px',
          boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: '#0f172a' }}>내 진급 상황</h3>
            <button onClick={() => setShowRankEdit(!showRankEdit)} style={{
              border: 'none', background: showRankEdit ? '#f1f5f9' : 'transparent',
              fontSize: '13px', color: '#526075', cursor: 'pointer',
              padding: '3px 4px', borderRadius: '8px',
            }}>
              {showRankEdit ? '닫기' : '✏️ 수동 조정'}
            </button>
          </div>

          {/* 현재 계급 표시 */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px',
            padding: '6px', borderRadius: '12px',
            background: `linear-gradient(135deg, ${accentColor}10, ${accentColor}05)`,
            border: `1px solid ${accentColor}15`,
          }}>
            <RankIcon level={activeRank as RankLevel} branch={branch} size={36} />
            <div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: accentColor }}>
                {RANK_LABELS[activeRank as RankLevel]}
              </div>
              <div style={{ fontSize: '13px', color: '#526075' }}>
                {enlistDate && autoRank !== rankOverride && rankOverride != null
                  ? `기본 진급: ${RANK_LABELS[autoRank as RankLevel]} → 수동 설정됨`
                  : `${currentBranch.label} 기본 진급 기준`
                }
              </div>
            </div>
          </div>

          {/* 진급 일정 */}
          {promotionDates && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', marginBottom: '12px' }}>
              {RANKS.map(r => {
                const dateKey = r.value === 1 ? 'private2' : r.value === 2 ? 'private1' : r.value === 3 ? 'corporal' : 'sergeant'
                const d = promotionDates[dateKey]
                const isCurrent = activeRank === r.value
                return (
                  <div key={r.value} style={{
                    textAlign: 'center', padding: '4px 2px', borderRadius: '10px',
                    background: isCurrent ? `${accentColor}10` : '#f8fafc',
                    border: isCurrent ? `1.5px solid ${accentColor}30` : '1.5px solid transparent',
                  }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: isCurrent ? accentColor : '#6b7280' }}>{r.label}</div>
                    <div style={{ fontSize: '11px', color: '#526075', marginTop: '2px' }}>{d.toISOString().slice(0,10).replaceAll('-', '.')}</div>
                  </div>
                )
              })}
            </div>
          )}

          {/* 계급 수정 패널 */}
          {showRankEdit && (
            <div style={{
              padding: '6px', borderRadius: '12px', background: '#f8fafc',
              border: '1px dashed #d1d5db',
            }}>
              <div style={{ fontSize: '13px', color: '#526075', marginBottom: '8px' }}>
                조기진급/진급누락 시 수동으로 변경하세요
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                {RANKS.map(r => {
                  const isActive = activeRank === r.value
                  return (
                    <button key={r.value} onClick={() => {
                      if (r.value === autoRank) {
                        handleRankOverride(null) // reset to auto
                      } else {
                        handleRankOverride(r.value)
                      }
                    }} style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                      padding: '4px 3px', border: `2px solid ${isActive ? accentColor : '#e5e7eb'}`,
                      borderRadius: '10px', cursor: 'pointer',
                      background: isActive ? `${accentColor}10` : '#fff', color: '#0f172a',
                    }}>
                      <RankIcon level={r.value as RankLevel} branch={branch} size={24} />
                      <span style={{ fontSize: '12px', fontWeight: 600 }}>{r.label}</span>
                    </button>
                  )
                })}
              </div>
              {rankOverride != null && (
                <button onClick={() => handleRankOverride(null)} style={{
                  marginTop: '8px', width: '100%', padding: '4px', border: 'none',
                  background: 'transparent', fontSize: '13px', color: '#526075',
                  cursor: 'pointer',
                }}>기본 진급으로 되돌리기</button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 탭 네비게이션 */}
      <div style={{ display: 'flex', gap: '8px', padding: '0 4px', marginBottom: '4px' }}>
        <button onClick={() => setActiveTab('info')} style={{ flex: 1, padding: '6px', borderRadius: '14px', border: 'none', fontSize: '16px', fontWeight: 700, background: activeTab === 'info' ? '#0f172a' : '#f8fafc', color: activeTab === 'info' ? '#fff' : '#64748b', cursor: 'pointer', transition: 'all 0.2s' }}>내 정보</button>
        <button onClick={() => setActiveTab('myPosts')} style={{ flex: 1, padding: '6px', borderRadius: '14px', border: 'none', fontSize: '16px', fontWeight: 700, background: activeTab === 'myPosts' ? '#0f172a' : '#f8fafc', color: activeTab === 'myPosts' ? '#fff' : '#64748b', cursor: 'pointer', transition: 'all 0.2s' }}>내 작성글</button>
        <button onClick={() => setActiveTab('bookmarks')} style={{ flex: 1, padding: '6px', borderRadius: '14px', border: 'none', fontSize: '16px', fontWeight: 700, background: activeTab === 'bookmarks' ? '#0f172a' : '#f8fafc', color: activeTab === 'bookmarks' ? '#fff' : '#64748b', cursor: 'pointer', transition: 'all 0.2s' }}>찜한 글</button>
      </div>

      {activeTab === 'info' && (
        <>
          {/* ── 연동 관리 카드 (현역병) ── */}
          {isSoldier && (
            <div style={{
              background: '#fff', borderRadius: '16px', padding: '10px',
              boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
            }}>
              <h3 style={{ margin: '0 0 16px', fontSize: '17px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                📬 연동 관리
                {receivedRequests.length > 0 && (
                  <span style={{ background: '#ef4444', color: '#fff', fontSize: '13px', fontWeight: 800, padding: '2px 4px', borderRadius: '10px' }}>
                    {receivedRequests.length}건
                  </span>
                )}
              </h3>

              {/* 받은 신청 */}
              {receivedRequests.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#64748b' }}>📥 받은 연동 신청</div>
                  {receivedRequests.map(req => (
                    <div key={req.id} style={{
                      padding: '7px', borderRadius: '14px', background: '#fef2f2',
                      border: '1px solid #fee2e2',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                        <div style={{
                          width: '36px', height: '36px', borderRadius: '50%',
                          background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          overflow: 'hidden', fontSize: '20px',
                        }}>
                          {req.requester?.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={req.requester.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            req.requester?.user_type === 'girlfriend' ? '💝' :
                            req.requester?.user_type === 'family' ? '🏠' : '🤝'
                          )}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>
                            {req.requester?.nickname || req.requester?.display_name || '사용자'}
                          </div>
                          <div style={{ fontSize: '13px', color: '#64748b' }}>
                            {req.requester?.relationship || (req.requester?.user_type === 'girlfriend' ? '여자친구' : req.requester?.user_type === 'family' ? '가족' : '친구')}
                          </div>
                        </div>
                      </div>
                      {req.message && (
                        <div style={{ fontSize: '14px', color: '#475569', marginBottom: '10px', padding: '4px', background: 'rgba(255,255,255,0.7)', borderRadius: '8px' }}>
                          &quot;{req.message}&quot;
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button onClick={() => handleAcceptRequest(req.id)} style={{
                          flex: 1, padding: '5px', borderRadius: '10px', border: 'none',
                          background: accentColor, color: '#fff', fontSize: '15px', fontWeight: 700, cursor: 'pointer',
                        }}>✅ 수락</button>
                        <button onClick={() => handleRejectRequest(req.id)} style={{
                          flex: 1, padding: '5px', borderRadius: '10px', border: 'none',
                          background: '#f1f5f9', color: '#64748b', fontSize: '15px', fontWeight: 700, cursor: 'pointer',
                        }}>거절</button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: '15px', color: '#526075', textAlign: 'center', padding: '6px', background: '#f8fafc', borderRadius: '12px', marginBottom: '16px' }}>
                  받은 연동 신청이 없습니다
                </div>
              )}

              {/* 연동된 지인 */}
              {connectedUsers.length > 0 && (
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#64748b', marginBottom: '8px' }}>🔗 연동된 지인</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {connectedUsers.map(u => (
                      <div key={u.id} style={{
                        display: 'flex', alignItems: 'center', gap: '10px',
                        padding: '5px 6px', borderRadius: '12px', background: '#f8fafc',
                      }}>
                        <div style={{
                          width: '32px', height: '32px', borderRadius: '50%',
                          background: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          overflow: 'hidden', fontSize: '14px',
                        }}>
                          {u.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={u.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            u.user_type === 'girlfriend' ? '💝' :
                            u.user_type === 'family' ? '🏠' : '🤝'
                          )}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>{u.nickname || u.display_name}</div>
                          <div style={{ fontSize: '13px', color: '#64748b' }}>{u.relationship || (u.user_type === 'girlfriend' ? '여자친구' : u.user_type === 'family' ? '가족' : '친구')}</div>
                        </div>
                        <span style={{ fontSize: '12px', color: '#10b981', fontWeight: 700 }}>연동중</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── 연동 신청 카드 (비현역) ── */}
          {!isSoldier && (
            <div style={{
              background: '#fff', borderRadius: '16px', padding: '10px',
              boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
            }}>
              <h3 style={{ margin: '0 0 16px', fontSize: '17px', fontWeight: 700, color: '#0f172a' }}>
                <span id="connect">🔍 용사 연동하기</span>
              </h3>

              {connectedSoldier ? (
                <div style={{
                  padding: '7px', borderRadius: '14px',
                  background: `linear-gradient(135deg, ${accentColor}10, ${accentColor}05)`,
                  border: `1px solid ${accentColor}20`, marginBottom: '12px',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <RankIcon level={connectedRank} branch={connectedSoldier.branch as Branch} size={28} />
                      <div>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>
                          {connectedSoldier.nickname || connectedSoldier.display_name}
                        </div>
                        <div style={{ fontSize: '13px', color: '#64748b' }}>
                          {BRANCHES.find(b => b.value === connectedSoldier.branch)?.label} · {RANK_LABELS[connectedRank]}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '12px', color: '#10b981', fontWeight: 700, background: '#dcfce7', padding: '3px 4px', borderRadius: '8px' }}>연동중</span>
                      <button onClick={handleDisconnect} style={{
                        border: '1px solid #e2e8f0', background: '#fff',
                        fontSize: '12px', fontWeight: 700, color: '#ef4444',
                        padding: '3px 4px', borderRadius: '8px', cursor: 'pointer',
                      }}>해제</button>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* 검색 */}
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <input
                      type="text" placeholder="용사 닉네임을 입력하세요"
                      value={searchNickname}
                      onChange={e => setSearchNickname(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleSearchSoldier()}
                      style={{
                        flex: 1, padding: '5px 7px', borderRadius: '12px',
                        border: '1.5px solid #e5e7eb', fontSize: '16px', outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                    <button onClick={handleSearchSoldier} disabled={searching || !searchNickname.trim()} style={{
                      padding: '5px 8px', borderRadius: '12px', border: 'none',
                      background: searching || !searchNickname.trim() ? '#e2e8f0' : accentColor,
                      color: '#fff', fontSize: '15px', fontWeight: 700, cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}>{searching ? '검색 중...' : '검색'}</button>
                  </div>

                  {/* 검색 결과 */}
                  {searchDone && searchResults.length === 0 && (
                    <div style={{ fontSize: '15px', color: '#526075', textAlign: 'center', padding: '8px', background: '#f8fafc', borderRadius: '12px', marginBottom: '12px' }}>
                      검색 결과가 없습니다. 닉네임을 다시 확인해주세요.
                    </div>
                  )}
                  {searchResults.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                      {searchResults.map(soldier => (
                        <div key={soldier.id} style={{
                          display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '6px', borderRadius: '14px', background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                        }}>
                          <div style={{
                            width: '36px', height: '36px', borderRadius: '50%',
                            background: `${accentColor}10`, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}>
                            {soldier.avatar_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={soldier.avatar_url} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                            ) : (
                              <RankIcon level={soldier.rank_level as RankLevel} branch={soldier.branch as Branch} size={22} />
                            )}
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>
                              {soldier.nickname || soldier.display_name}
                            </div>
                            <div style={{ fontSize: '13px', color: '#64748b' }}>
                              {BRANCHES.find(b => b.value === soldier.branch)?.label} · {RANK_LABELS[soldier.rank_level as RankLevel]}
                            </div>
                          </div>
                          <button
                            onClick={() => handleSendRequest(soldier.id)}
                            disabled={sendingRequest}
                            style={{
                              padding: '4px 7px', borderRadius: '10px', border: 'none',
                              background: sendingRequest ? '#e2e8f0' : '#3b82f6',
                              color: '#fff', fontSize: '14px', fontWeight: 700, cursor: 'pointer',
                            }}
                          >{sendingRequest ? '신청중...' : '연동 신청'}</button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 보낸 신청 내역 */}
                  {sentRequests.length > 0 && (
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 600, color: '#64748b', marginBottom: '8px' }}>📤 보낸 신청</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {sentRequests.map(req => {
                          const statusMap: Record<string, { label: string, color: string, bg: string }> = {
                            pending: { label: '대기중', color: '#f59e0b', bg: '#fef3c7' },
                            accepted: { label: '수락됨', color: '#10b981', bg: '#dcfce7' },
                            rejected: { label: '거절됨', color: '#ef4444', bg: '#fee2e2' },
                          }
                          const st = statusMap[req.status] || statusMap.pending
                          return (
                            <div key={req.id} style={{
                              display: 'flex', alignItems: 'center', gap: '10px',
                              padding: '5px 6px', borderRadius: '12px', background: '#f8fafc',
                            }}>
                              <RankIcon level={(req.soldier?.rank_level || 1) as RankLevel} branch={(req.soldier?.branch || 'army') as Branch} size={22} />
                              <div style={{ flex: 1 }}>
                                <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                                  {req.soldier?.nickname || req.soldier?.display_name || '용사'}
                                </div>
                              </div>
                              <span style={{
                                fontSize: '12px', fontWeight: 700, color: st.color,
                                background: st.bg, padding: '3px 4px', borderRadius: '8px',
                              }}>{st.label}</span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}


          <div style={{
            background: '#fff', borderRadius: '16px', padding: '10px',
            boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
          }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '17px', fontWeight: 700, color: '#0f172a' }}>
              💰 밀포인트 & 초대
            </h3>

            {/* 포인트 잔액 */}
            <div style={{
              padding: '8px', borderRadius: '14px', marginBottom: '14px',
              background: `linear-gradient(135deg, ${accentColor}, ${accentColor}cc)`,
              color: '#fff',
            }}>
              <div style={{ fontSize: '13px', opacity: 0.8, marginBottom: '4px' }}>내 밀포인트</div>
              <div style={{ fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em' }}>
                {myPoints === null ? '조회 불가' : myPoints.toLocaleString() + 'P'}
              </div>
              <div style={{ fontSize: '12px', opacity: 0.7, marginTop: '4px' }}>
                초대한 지인: {inviteCount}명
              </div>
            </div>

            {/* 내 초대코드 */}
            <div style={{
              padding: '7px', borderRadius: '12px', background: '#f8fafc',
              border: '1px solid #e2e8f0', marginBottom: '10px',
            }}>
              <div style={{ fontSize: '13px', color: '#526075', marginBottom: '6px' }}>내 초대코드</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{
                  flex: 1, fontSize: '22px', fontWeight: 800, color: accentColor,
                  letterSpacing: '0.1em',
                }}>
                  {myInviteCode || '로딩...'}
                </span>
                <button onClick={handleCopyInviteCode} style={{
                  padding: '4px 6px', borderRadius: '8px', border: 'none',
                  background: codeCopied ? '#10b981' : '#0f172a', color: '#fff',
                  fontSize: '13px', fontWeight: 700, cursor: 'pointer',
                  transition: 'all 0.2s',
                }}>
                  {codeCopied ? '✓ 복사됨' : '복사'}
                </button>
              </div>
            </div>

            {/* 초대 링크 공유 */}
            <button onClick={handleShareInvite} style={{
              width: '100%', padding: '6px', borderRadius: '12px', border: 'none',
              background: 'linear-gradient(135deg, #10b981, #059669)',
              color: '#fff', fontSize: '15px', fontWeight: 700, cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(16,185,129,0.25)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
            }}>
              <span>📨</span> 초대 링크 보내기 (가입시 양쪽 2,000P + 1,000P!)
            </button>
          </div>

          {/* 메뉴 리스트 */}
          <div style={{
            background: '#fff', borderRadius: '16px', overflow: 'hidden',
            boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
          }}>
            {/* 마케팅 수신 동의 토글 */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: '12px',
              padding: '14px 16px', borderBottom: '1px solid #f1f5f9'
            }}>
              <span style={{ fontSize: '20px' }}>🔔</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '16px', fontWeight: 600, color: '#0f172a' }}>혜택 및 광고 알림</div>
                <div style={{ fontSize: '13px', color: '#526075' }}>이벤트성 마케팅 정보 수신</div>
              </div>
              <div
                onClick={() => handleMarketingToggle(!profile?.marketing_agreed)}
                style={{
                  width: '40px', height: '22px', borderRadius: '11px',
                  background: profile?.marketing_agreed ? accentColor : '#e2e8f0',
                  position: 'relative', cursor: 'pointer', transition: 'all 0.2s'
                }}
              >
                <div style={{
                  width: '18px', height: '18px', borderRadius: '50%', background: '#fff',
                  position: 'absolute', top: '2px',
                  left: profile?.marketing_agreed ? '20px' : '2px',
                  transition: 'all 0.2s'
                }} />
              </div>
            </div>

            {MENU_ITEMS.map((item, idx) => (
              <div key={item.label} onClick={() => {
                if ('href' in item && item.href) router.push(item.href)
                if ('action' in item && item.action) item.action()
              }} style={{
                display: 'flex', alignItems: 'center', gap: '12px',
                padding: '14px 16px', cursor: 'pointer',
                borderBottom: idx < MENU_ITEMS.length - 1 ? '1px solid #f1f5f9' : 'none',
              }}>
                <span style={{ fontSize: '20px' }}>{item.icon}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '16px', fontWeight: 600, color: '#0f172a' }}>{item.label}</div>
                  <div style={{ fontSize: '13px', color: '#526075' }}>{item.desc}</div>
                </div>
                <span style={{ fontSize: '16px', color: '#d1d5db' }}>›</span>
              </div>
            ))}
          </div>

          {/* Legal Modal */}
          {legalModal.show && (
            <div style={{
              position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
              backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              zIndex: 1000, padding: '10px'
            }}>
              <div style={{
                backgroundColor: 'white', borderRadius: '16px', width: '100%', maxWidth: '400px',
                maxHeight: '80vh', display: 'flex', flexDirection: 'column'
              }}>
                <div style={{ padding: '10px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>{legalModal.title}</h3>
                  <button onClick={() => setLegalModal({ ...legalModal, show: false })} style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer' }}>✕</button>
                </div>
                <div style={{ padding: '10px', overflowY: 'auto', fontSize: '15px', lineHeight: 1.6, whiteSpace: 'pre-wrap', color: '#334155' }}>
                  {legalModal.content}
                  {legalModal.title === '마케팅 정보 수신 동의' && (
                    <div style={{ marginTop: '16px', padding: '6px', background: '#f8fafc', borderRadius: '8px', fontSize: '14px', color: '#64748b' }}>
                      동의 상태: {profile?.marketing_agreed ? '동의함' : '동의하지 않음'}
                      {profile?.marketing_agreed_at && ` (${formatDate(new Date(profile.marketing_agreed_at))})`}
                    </div>
                  )}
                </div>
                <div style={{ padding: '8px', borderTop: '1px solid #f1f5f9' }}>
                  <button
                    onClick={() => setLegalModal({ ...legalModal, show: false })}
                    style={{ width: '100%', padding: '6px', backgroundColor: accentColor, color: 'white', border: 'none', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    닫기
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {activeTab === 'myPosts' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h3 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 700, color: '#0f172a' }}>📝 내가 쓴 글</h3>
          {myPosts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '15px', color: '#526075', fontSize: '15px', background: '#fff', borderRadius: '16px' }}>작성한 글이 없습니다</div>
          ) : (
            myPosts.map(p => {
              const boardName = p.board_type === 'benefits' ? '슬병혜택' : '커뮤니티'
              return (
                <div key={p.id} onClick={() => router.push(p.board_type === 'benefits' ? '/benefits' : '/board')} style={{
                  padding: '8px', borderRadius: '16px', background: '#fff',
                  border: '1px solid #f1f5f9', cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 800, color: accentColor, background: `${accentColor}15`, padding: '3px 4px', borderRadius: '6px' }}>{boardName}</span>
                    <span style={{ fontSize: '13px', color: '#64748b', fontWeight: 600 }}>{p.category}</span>
                    <span style={{ fontSize: '12px', color: '#526075', marginLeft: 'auto' }}>{formatDate(new Date(p.created_at))}</span>
                  </div>
                  <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</div>
                  {p.body && (
                    <div style={{ fontSize: '14px', color: '#64748b', marginBottom: '10px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {p.body}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '12px', fontSize: '13px', color: '#64748b' }}>
                    <span>❤️ {p.likes_count}</span>
                    <span>💬 {p.comments_count}</span>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {activeTab === 'bookmarks' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h3 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 700, color: '#0f172a' }}>❤️ 찜한 글</h3>
          {bookmarkedPosts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '15px', color: '#526075', fontSize: '15px', background: '#fff', borderRadius: '16px' }}>찜한 게시글이 없습니다.</div>
          ) : (
            bookmarkedPosts.map(p => {
              const boardName = p.board_type === 'benefits' ? '슬병혜택' : '커뮤니티'
              return (
                <div key={p.id} onClick={() => router.push(p.board_type === 'benefits' ? '/benefits' : '/board')} style={{
                  padding: '8px', borderRadius: '16px', background: '#fff',
                  border: '1px solid #f1f5f9', cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 800, color: accentColor, background: `${accentColor}15`, padding: '3px 4px', borderRadius: '6px' }}>{boardName}</span>
                    <span style={{ fontSize: '13px', color: '#64748b', fontWeight: 600 }}>{p.category}</span>
                    <span style={{ fontSize: '12px', color: '#526075', marginLeft: 'auto' }}>{formatDate(new Date(p.created_at))}</span>
                  </div>
                  <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</div>
                  {p.body && (
                    <div style={{ fontSize: '14px', color: '#64748b', marginBottom: '10px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {p.body}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '12px', fontSize: '13px', color: '#64748b' }}>
                    <span>❤️ {p.likes_count}</span>
                    <span>💬 {p.comments_count}</span>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      <button
        onClick={handleSignOut}
        style={{
          marginTop: '8px',
          width: '100%',
          padding: '8px',
          borderRadius: '16px',
          border: 'none',
          background: '#fff',
          color: '#ef4444',
          fontSize: '17px',
          fontWeight: 700,
          boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px'
        }}
      >
        <span>🚪</span> {isGuest ? '체험 종료 후 로그인' : '로그아웃'}
      </button>

      {!isGuest && (
        <div style={{ textAlign: 'center', marginTop: '20px', paddingBottom: '40px' }}>
          <button
            onClick={() => {
              setWithdrawalStep(1)
              setWithdrawalReason('')
              setShowWithdrawalModal(true)
            }}
            style={{
              background: 'none', border: 'none', color: '#526075',
              fontSize: '15px', textDecoration: 'underline', cursor: 'pointer'
            }}
          >
            탈퇴하려면 여기를 눌러주세요.
          </button>
        </div>
      )}

      {/* ── 탈퇴 모달 ── */}
      {showWithdrawalModal && (
        <div role="dialog" aria-modal="true" aria-label="회원 탈퇴" style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
          zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '12px',
        }} onClick={() => { if (!deleting) setShowWithdrawalModal(false) }}>
          <div style={{
            background: '#fff', borderRadius: '24px', padding: '12px',
            width: '100%', maxWidth: '360px', position: 'relative'
          }} onClick={e => e.stopPropagation()}>
            {withdrawalStep === 1 ? (
              <>
                <h3 style={{ margin: '0 0 8px', fontSize: '20px', fontWeight: 800 }}>슬기로운 병영생활을 떠나시나요?</h3>
                <p style={{ margin: '0 0 20px', fontSize: '15px', color: '#64748b', lineHeight: 1.5 }}>
                  탈퇴하시려는 이유를 알려주시면<br />더 나은 서비스를 만드는 데 참고하겠습니다.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {withdrawalReasons.map(r => (
                    <button
                      key={r}
                      onClick={() => setWithdrawalReason(r)}
                      style={{
                        padding: '6px 8px', borderRadius: '12px', textAlign: 'left',
                        fontSize: '15px', fontWeight: 600, border: '1.5px solid',
                        borderColor: withdrawalReason === r ? accentColor : '#f1f5f9',
                        background: withdrawalReason === r ? `${accentColor}10` : '#fff',
                        color: withdrawalReason === r ? accentColor : '#475569',
                        cursor: 'pointer'
                      }}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <button
                  disabled={!withdrawalReason}
                  onClick={() => setWithdrawalStep(2)}
                  style={{
                    marginTop: '24px', width: '100%', padding: '7px', borderRadius: '14px',
                    border: 'none', background: withdrawalReason ? accentColor : '#e2e8f0',
                    color: '#fff', fontSize: '16px', fontWeight: 700, cursor: 'pointer'
                  }}
                >
                  다음으로
                </button>
              </>
            ) : (
              <>
                <div style={{ textAlign: 'center', marginBottom: '16px' }}>
                  <span style={{ fontSize: '40px' }}>⚠️</span>
                </div>
                <h3 style={{ margin: '0 0 8px', fontSize: '20px', fontWeight: 800, textAlign: 'center' }}>잠깐! 다시 한번 확인해 주세요</h3>
                <div style={{
                  background: '#fff1f2', borderRadius: '16px', padding: '8px',
                  marginBottom: '20px', border: '1px solid #fee2e2'
                }}>
                  <p style={{ margin: 0, fontSize: '15px', color: '#e11d48', fontWeight: 700, lineHeight: 1.6, textAlign: 'center' }}>
                    탈퇴 시 현재 보유 중인 모든<br />
                    <span style={{ fontSize: '17px' }}>밀리포인트({profile?.points?.toLocaleString()}P)</span>가<br />
                    즉시 소멸되며 복구가 불가능합니다.
                  </p>
                </div>
                <p style={{ margin: '0 0 24px', fontSize: '15px', color: '#64748b', textAlign: 'center', lineHeight: 1.5 }}>
                  작성한 글·댓글·사진, 휴가 기록, 지인 연동과 계정이 모두 삭제됩니다.
                  내 글에 달린 댓글도 함께 삭제됩니다. 삭제 후에는 복구할 수 없습니다.<br />
                  정말로 탈퇴하시겠습니까?
                </p>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    onClick={() => { if (!deleting) setShowWithdrawalModal(false) }}
                    style={{ flex: 1, padding: '7px', borderRadius: '14px', border: 'none', background: '#f1f5f9', color: '#64748b', fontSize: '16px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    취소
                  </button>
                  <button
                    disabled={deleting} onClick={handleWithdrawal}
                    style={{ flex: 1, padding: '7px', borderRadius: '14px', border: 'none', background: '#ef4444', color: '#fff', fontSize: '16px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    탈퇴하기
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

