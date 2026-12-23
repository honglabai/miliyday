"use client"
import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { isAdmin, useAuth } from './AuthProvider'
import CommunityCard from './CommunityCard'
import CommunityComposer from './CommunityComposer'
import { categoriesFor, communityHref, postKey, readCommunityLocation, sectionLabels, type CommunityPost, type CommunitySection, type PostSection } from '@/lib/communityModel'
import { createCommunityPost, loadLatestNotice, type CommunityQuery, type PostDraft } from '@/lib/communityData'
import { useCommunityList } from '@/lib/useCommunityList'
import { earnContentReward } from '@/lib/pointUtils'

export default function CommunityPage() {
  const pathname = usePathname()
  const params = useSearchParams()
  const {user, profile, pendingRequests} = useAuth()
  const location = readCommunityLocation(pathname, params)
  const [notification, setNotification] = useState<{userId?: string; message: string} | null>(null)
  useEffect(() => {
    if (!notification) return
    const timer = setTimeout(() => setNotification(null),6000)
    return () => clearTimeout(timer)
  }, [notification])
  useEffect(() => {
    if (location.postId) return
    try { sessionStorage.setItem('mili-community-tab:'+ (user?.id ?? 'guest'),communityHref(location.section,undefined,location.category)) }
    catch { /* optional navigation preference */ }
  }, [location.section,location.category,location.postId,user?.id])
  // A new key clears all cached rows, drafts and comments on identity or scope change.
  const scope = JSON.stringify([location.section,location.category,location.postId,user?.id,profile?.connected_soldier_id,pendingRequests])
  return <>
    <CommunityContent key={scope} {...location} userId={user?.id} admin={isAdmin(profile)}
      onNotice={message => setNotification({userId:user?.id,message})} />
    {notification && notification.userId === user?.id && <div className="community-toast mili-item" role="status">{notification.message}</div>}
  </>
}

function CommunityContent({section, category, postId, userId, admin, onNotice}: CommunityQuery & {admin:boolean;onNotice:(message:string)=>void}) {
  const router = useRouter()
  const {rows,setRows,loading,failed,more,read,revision} = useCommunityList({section,category,postId,userId})
  const [composer,setComposer] = useState(false)
  const [notice,setNotice] = useState<{id:string;title:string}|null>(null)
  const changeComposer = useCallback((open:boolean) => setComposer(open), [])

  const noticeId = useMemo(() => rows.find(post => post.section === 'board' && post.category === '공지사항')?.id, [rows])
  useEffect(() => {
    if (section !== 'all' || postId) return
    let active = true
    loadLatestNotice().then(value => { if (active) setNotice(value) }).catch(() => {})
    return () => { active = false }
  }, [section,postId,noticeId])

  function navigate(value: CommunitySection, filter = '전체') {
    router.push(communityHref(value,undefined,filter),{scroll:false})
  }
  function openComposer() {
    if (!userId) { alert('로그인이 필요합니다.'); return }
    setComposer(true)
  }
  async function submit(draft: PostDraft, id: string) {
    if (!userId) throw new Error('로그인이 필요합니다.')
    const saved = await createCommunityPost(draft,userId,id)
    // The write has succeeded. A reward response failure must never trigger a second insert.
    onNotice('글 저장 완료 · 포인트 확인 중…')
    let message = '글 저장 완료'
    try {
      const reward = await earnContentReward(saved.section === 'share' ? 'feed_reward' : 'post_reward',saved.id)
      if (reward.failed) message += ' · 포인트 지급 여부를 확인하지 못했습니다.'
      else if (reward.earned) message += ` · ${reward.points}P 적립 (오늘 ${reward.remaining}회 남음)`
    } catch { message += ' · 포인트 지급 여부를 확인하지 못했습니다.' }
    setComposer(false)
    onNotice(message)
    // Refresh the visible list to avoid stale cursor buffers. A private post
    // is opened through the author's own filter.
    if (saved.section === 'share' && saved.visibility === 'private' && (section !== 'share' || category !== '내 글')) {
      router.push(communityHref('share',undefined,'내 글'))
    } else if (postId || (section !== 'all' && section !== saved.section)
      || (section !== 'share' && category !== '전체' && category !== saved.category)) {
      router.push(communityHref(saved.section))
    } else void read(true)
  }
  function onChange(post: CommunityPost, changes: Partial<CommunityPost>) {
    setRows(old => old.map(row => postKey(row) === postKey(post) ? {...row,...changes} : row)
      .filter(row => section === 'all' || section === 'share' || category === '전체' || row.category === category || !!postId))
  }
  const filters = section === 'share' ? ['내 글'] : categoriesFor(section)

  return <div className="mili-feed mili-page mili-cards board-feed">
    <div className="mili-heading">
      <h2>👥 커뮤니티</h2>
      <button onClick={openComposer}>✏️ 글쓰기</button>
    </div>
    <div className="mili-tabs community-tabs" aria-label="커뮤니티 분류">
      {(Object.keys(sectionLabels) as CommunitySection[]).map(value => <button key={value} aria-pressed={section===value} onClick={() => navigate(value)}>{sectionLabels[value]}</button>)}
    </div>
    {notice && !postId && <Link className="community-notice" href={communityHref('board',notice.id)}>
      <strong>공지사항</strong><span>{notice.title}</span><span aria-hidden="true">›</span>
    </Link>}
    {postId ? <Link className="mili-action" href={communityHref(section)}>전체 목록 보기</Link> :
      <div className="community-filters">
        <span className="mili-meta">최신순</span>
        {!!filters.length && <select aria-label="세부 분류" value={category} onChange={e => navigate(section,e.target.value)}>
          <option value="전체">{section === 'share' ? '볼 수 있는 소식' : '모든 분류'}</option>
          {filters.map(value => <option key={value}>{value}</option>)}
        </select>}
      </div>}
    {failed.length > 0 && <div className="mili-panel community-error-panel" role="status">
      <p className="mili-copy">{failed.map(source => source === 'feed' ? '생활공유' : '소통·혜택').join(', ')} 조회 실패</p>
      <button className="mili-action" disabled={loading} onClick={() => void read(false,true)}>조회 실패 · 다시 시도</button>
    </div>}
    {!rows.length && loading ? <div className="mili-empty">불러오는 중...</div> :
      !rows.length && !failed.length ? <div className="mili-empty">{postId ? '글을 찾을 수 없거나 읽을 권한이 없습니다.' : category === '내 글' && !userId ? '로그인 후 내 글을 확인할 수 있습니다.' : '아직 작성된 게시글이 없습니다.'}</div> : null}
    <div className="mili-cards">
      {rows.map(post => <CommunityCard key={revision+':'+postKey(post)} post={post} userId={userId} admin={admin} detail={!!postId}
        onChange={onChange} onDelete={removed => setRows(old => old.filter(row => postKey(row)!==postKey(removed)))} />)}
    </div>
    {more && <button className="mili-action" disabled={loading} onClick={() => void read()}>{loading ? '불러오는 중…' : '더 보기'}</button>}
    {composer && <CommunityComposer initialSection={section === 'all' ? '' : section as PostSection}
      initialCategory={category} admin={admin} onOpenChange={changeComposer} onSubmit={submit} />}
  </div>
}
