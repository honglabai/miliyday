"use client"
import { useLayoutEffect, useRef, useState } from 'react'
import { SITE_URL } from '@/constants/site'
import RankIcon, { type Branch, type RankLevel } from './RankIcon'
import PostByline from './PostByline'
import { addCommunityComment, deleteCommunityPost, loadCommunityComments, setBookmark, updateCommunityPost, setReaction, type CommunityComment } from '@/lib/communityData'
import { categoriesFor, communityHref, sectionLabels, visibilityLabels, formatTimeAgo, type CommunityPost } from '@/lib/communityModel'

interface Props {
  post: CommunityPost
  userId?: string
  admin: boolean
  detail: boolean
  onChange: (post: CommunityPost, changes: Partial<CommunityPost>) => void
  onDelete: (post: CommunityPost) => void
}

export default function CommunityCard({post, userId, admin, detail, onChange, onDelete}: Props) {
  const feed = post.section === 'share'
  const owner = !!userId && post.ownerId === userId
  const canEdit = owner || (!feed && admin)
  const canDelete = owner || admin
  const [expanded, setExpanded] = useState(detail)
  const [long, setLong] = useState(false)
  const bodyRef = useRef<HTMLParagraphElement>(null)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(post.title)
  const [body, setBody] = useState(post.body)
  const [category, setCategory] = useState(post.category || (post.section === 'benefits' ? 'PX핫템' : '자유'))
  const [showComments, setShowComments] = useState(false)
  const [comments, setComments] = useState<CommunityComment[]>([])
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)

  async function perform(action: () => Promise<void>, message: string) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch { setError(message) }
    finally { pending.current = false; setBusy(false) }
  }
  function requireMember() {
    if (userId) return true
    alert('로그인이 필요합니다.')
    return false
  }
  async function sharePost() {
    if (post.visibility !== 'public') return
    const data = {title: post.title || '슬기로운 병영생활', text: post.body, url: SITE_URL + communityHref(post.section, post.id)}
    try {
      if (navigator.share) await navigator.share(data)
      else {
        await navigator.clipboard.writeText(`${data.title}\n${data.text}\n${data.url}`)
        alert('링크가 복사되었습니다.')
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setError('공유하지 못했습니다. 다시 시도해 주세요.')
    }
  }
  useLayoutEffect(() => {
    const element = bodyRef.current
    if (!element || expanded || detail) return
    const measure = () => setLong(element.scrollHeight > element.clientHeight + 1)
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [post.body,expanded,detail,editing])
  const label = feed ? visibilityLabels[post.visibility] : post.category || sectionLabels[post.section]
  return <article data-post-key={`${post.section}:${post.id}`}>
    <PostByline name={post.author?.nickname || '사용자'} avatar={post.author?.avatar_url}
      branch={post.author?.branch} rank={post.author?.rank_level} showRank={!feed}
      time={formatTimeAgo(post.createdAt)} label={label} color={feed ? '#526075' : post.section === 'benefits' ? '#195dbe' : post.category === '공지사항' ? '#bc3434' : '#245632'}>
      {canDelete && <div className="post-tools">
        {canEdit && <button disabled={busy} onClick={() => {
          setTitle(post.title); setBody(post.body); setCategory(post.category || (post.section === 'benefits' ? 'PX핫템' : '자유'))
          setEditing(true)
        }}>수정</button>}
        <button disabled={busy} onClick={() => {
          if (confirm('정말 삭제하시겠습니까?')) void perform(async () => { await deleteCommunityPost(post); onDelete(post) }, '글을 삭제하지 못했습니다.')
        }}>삭제</button>
      </div>}
    </PostByline>
    {editing ? <div className="post-body community-edit">
      {!feed && <>
        <select aria-label="분류 수정" value={category} disabled={busy} onChange={e => setCategory(e.target.value)}>
          {Array.from(new Set([...categoriesFor(post.section), category])).filter(value => value !== '공지사항' || admin).map(value => <option key={value}>{value}</option>)}
        </select>
        <input aria-label="제목 수정" value={title} disabled={busy} onChange={e => setTitle(e.target.value)} />
      </>}
      <textarea aria-label="본문 수정" value={body} rows={4} disabled={busy} onChange={e => setBody(e.target.value)} />
      <div className="community-form-actions">
        <button className="mili-minor" disabled={busy} onClick={() => setEditing(false)}>취소</button>
        <button className="mili-button community-primary" disabled={busy} onClick={() => {
          if (feed ? !body.trim() && !post.images.length : !title.trim() || !body.trim()) { setError('필수 내용을 입력해 주세요.'); return }
          if (!feed && category === '공지사항' && !admin) return
          void perform(async () => {
            await updateCommunityPost(post, {title, body, category})
            onChange(post, feed ? {body:body.trim()} : {title:title.trim(),body:body.trim(),category})
            setEditing(false)
          }, '글을 수정하지 못했습니다.')
        }}>저장</button>
      </div>
    </div> : <>
      {feed ? post.body && <div className="post-body"><p ref={bodyRef} className={!expanded && !detail ? 'community-clamped' : ''}>{post.body}</p></div> :
        <div className="post-body"><h3>{post.title}</h3><p ref={bodyRef} className={!expanded && !detail ? 'community-clamped' : ''}>{post.body}</p></div>}
      {long && !detail && <button className="community-expand mili-minor" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '접기' : '본문 더 보기'}</button>}
    </>}
    {!!post.images.length && <div className={'community-media' + (post.images.length > 1 ? ' community-carousel' : '')}>
      {post.images.map((src,i) => <div key={i}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="post" loading="lazy" />
      </div>)}
    </div>}
    {post.images.length > 1 && <p className="mili-meta community-image-count">사진 {post.images.length}장 · 옆으로 밀어 보기</p>}
    <div className="post-actions">
      <button aria-label={`좋아요 ${post.likes}`} aria-pressed={post.liked} disabled={busy} onClick={() => {
        if (!requireMember()) return
        void perform(async () => {
          const total = await setReaction(post.id, feed, !post.liked)
          if (total !== null) onChange(post, {liked:!post.liked,likes:total})
        }, '좋아요를 저장하지 못했습니다.')
      }}>{post.liked ? '❤️' : '🤍'} {post.likes}</button>
      {!feed && <button aria-label="찜" aria-pressed={post.bookmarked} disabled={busy} onClick={() => {
        if (!requireMember()) return
        void perform(async () => { await setBookmark(post,userId!,!post.bookmarked); onChange(post,{bookmarked:!post.bookmarked}) }, '찜을 저장하지 못했습니다.')
      }}>{post.bookmarked ? '🔖' : '📑'}</button>}
      <button aria-label={`댓글 ${post.comments}`} aria-expanded={showComments} disabled={busy} onClick={() => {
        if (showComments) setShowComments(false)
        else void perform(async () => { setComments(await loadCommunityComments(post)); setShowComments(true) }, '댓글을 불러오지 못했습니다.')
      }}>💬 {post.comments}</button>
      {post.visibility === 'public' && <button className="post-share" onClick={() => void sharePost()}>📤 공유</button>}
    </div>
    {showComments && <div className="post-comments">
      {comments.map(item => <div className="post-comment" key={item.id}>
        <span className="community-comment-avatar">
          {item.author?.avatar_url ?
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.author.avatar_url} alt="" /> :
            <RankIcon size={18} level={(item.author?.rank_level || 1) as RankLevel} branch={(item.author?.branch || 'army') as Branch} />}
        </span>
        <div><strong className="mili-author">{item.author?.nickname || '사용자'}</strong> <time className="mili-meta">{formatTimeAgo(item.createdAt)}</time><p className="mili-copy">{item.body}</p></div>
      </div>)}
      <form className="community-comment-form" onSubmit={e => {
        e.preventDefault()
        if (!requireMember() || !comment.trim()) return
        void perform(async () => {
          const item = await addCommunityComment(post,userId!,comment.trim())
          setComments(old => [...old,item]); setComment('')
          onChange(post,{comments:post.comments+1})
        }, '댓글을 저장하지 못했습니다.')
      }}>
        <input aria-label="댓글 내용" placeholder="댓글을 남겨보세요..." value={comment} disabled={busy} onChange={e => setComment(e.target.value)} />
        <button className="mili-minor community-primary" disabled={busy || !comment.trim()}>등록</button>
      </form>
    </div>}
    {error && <p className="post-body mili-copy community-error" role="alert">{error}</p>}
  </article>
}
