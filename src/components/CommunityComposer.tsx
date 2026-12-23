"use client"
import { useRef, useState } from 'react'
import { useModal } from '@/lib/useModal'
import { categoriesFor, sectionLabels, visibilityLabels, type PostSection } from '@/lib/communityModel'
import type { PostDraft } from '@/lib/communityData'
import type { Visibility } from '@/types/database'

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reject
    reader.onload = () => {
      const image = new Image()
      image.onerror = reject
      image.onload = () => {
        try {
          const scale = Math.min(1, 800 / image.width)
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(image.width * scale))
          canvas.height = Math.max(1, Math.round(image.height * scale))
          const context = canvas.getContext('2d')
          if (!context) throw new Error('사진 처리 실패')
          context.drawImage(image, 0, 0, canvas.width, canvas.height)
          resolve(canvas.toDataURL('image/webp', 0.8))
        } catch (error) { reject(error) }
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

interface Props {
  initialSection: PostSection | ''
  initialCategory: string
  admin: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (draft: PostDraft, id: string) => Promise<void>
}

export default function CommunityComposer({initialSection, initialCategory, admin, onOpenChange, onSubmit}: Props) {
  const [section, setSection] = useState(initialSection)
  const defaultCategory = (value: PostSection | '') => value === 'benefits' ? 'PX핫템' : '자유'
  const [category, setCategory] = useState(categoriesFor(initialSection || 'all').includes(initialCategory) && (initialCategory !== '공지사항' || admin) ? initialCategory : defaultCategory(initialSection))
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [visibility, setVisibility] = useState<Visibility>('connections')
  const [saving, setSaving] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef<string | null>(null)
  const [sectionLocked, setSectionLocked] = useState(false)
  const running = useRef(false)
  useModal(true, onOpenChange, saving || processing)
  const limit = section === 'share' ? 4 : 1

  async function addImages(files: File[]) {
    setProcessing(true)
    setError('')
    try {
      const selected = files.slice(0, limit - images.length)
      const compressed = await Promise.all(selected.map(compressImage))
      setImages(old => [...old, ...compressed].slice(0, limit))
    } catch { setError('사진을 처리하지 못했습니다. 다시 선택해 주세요.') }
    finally { setProcessing(false) }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!section || running.current || processing) return
    if (section === 'share' ? !body.trim() && !images.length : !title.trim() || !body.trim()) {
      setError(section === 'share' ? '내용 또는 사진을 입력해 주세요.' : '제목과 내용을 입력해 주세요.')
      return
    }
    if (section !== 'share' && (!categoriesFor(section).includes(category) || (category === '공지사항' && !admin))) return
    running.current = true
    setSaving(true)
    setError('')
    try {
      requestId.current ??= crypto.randomUUID()
      setSectionLocked(true)
      await onSubmit({section, title, body, category, images, visibility}, requestId.current)
    } catch {
      setError('글을 저장하지 못했습니다. 입력 내용을 확인하고 다시 시도해 주세요.')
    } finally {
      running.current = false
      setSaving(false)
    }
  }

  return <div className="community-overlay" role="dialog" aria-modal="true" aria-label="글쓰기">
    <form className="community-dialog" onSubmit={submit}>
      <h3 className="mili-title">새 게시물 작성</h3>
      <label className="mili-label">게시 유형
        <select value={section} required disabled={saving || processing || sectionLocked} onChange={e => {
          const value = e.target.value as PostSection | ''
          setSection(value)
          setCategory(defaultCategory(value))
          if (value !== 'share') setImages(old => old.slice(0, 1))
        }}>
          <option value="" disabled>게시 유형을 선택하세요</option>
          {(['board','benefits','share'] as const).map(value => <option key={value} value={value}>{sectionLabels[value]}</option>)}
        </select>
      </label>
      {section && <>
        {section !== 'share' ? <>
          <label className="mili-label">분류<select value={category} disabled={saving} onChange={e => setCategory(e.target.value)}>
            {categoriesFor(section).filter(value => value !== '공지사항' || admin).map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label className="mili-label">제목<input placeholder="제목을 입력하세요" value={title} disabled={saving} onChange={e => setTitle(e.target.value)} required /></label>
          <span className="mili-meta">🌐 전체공개</span>
        </> : <label className="mili-label">공개 범위<select value={visibility} disabled={saving} onChange={e => setVisibility(e.target.value as Visibility)}>
          {Object.entries(visibilityLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
        <label className="mili-label">내용<textarea placeholder="내용을 자세히 작성해 주세요" rows={4} value={body} disabled={saving} onChange={e => setBody(e.target.value)} /></label>
        <div className="community-preview-images">{images.map((src,index) => <div key={index}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`첨부 사진 ${index+1}`} />
          <button type="button" disabled={saving || processing} onClick={() => setImages(old => old.filter((_,i) => i !== index))} aria-label={`사진 ${index+1} 삭제`}>✕</button>
        </div>)}</div>
        <label className="community-file mili-minor">📷 사진 첨부 ({images.length}/{limit})
          <span>{processing ? '사진 처리 중…' : '사진 선택'}</span>
          <input aria-label="사진 선택" type="file" accept="image/*" multiple={limit > 1} disabled={saving || processing || images.length >= limit} onChange={e => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (files.length) void addImages(files)
          }} />
        </label>
      </>}
      {error && <p role="alert" className="mili-copy community-error">{error}</p>}
      <div className="community-form-actions">
        <button type="button" className="mili-button" disabled={saving || processing} onClick={() => onOpenChange(false)}>취소</button>
        <button type="submit" className="mili-button community-primary" disabled={!section || saving || processing}>{saving ? '저장 중…' : '등록하기'}</button>
      </div>
    </form>
  </div>
}
