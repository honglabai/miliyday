import type { ReactNode } from 'react'
import RankIcon, { BRANCHES, RANKS } from './RankIcon'

interface Props {
  name: string
  avatar?: string | null
  branch?: string | null
  rank?: number | null
  showRank?: boolean
  time: string
  label?: string | null
  color?: string
  children?: ReactNode
}

export default function PostByline({name, avatar, branch, rank, showRank, time, label, color, children}: Props) {
  const unit = BRANCHES.find(b => b.value === branch)
  const level = RANKS.find(r => r.value === rank)
  const detail = showRank && unit && [unit.label, level?.label].filter(Boolean).join(' · ')

  return <div className="post-byline">
    <span className="post-avatar">
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatar} alt="" />
      ) : <RankIcon level={level?.value ?? 1} branch={unit?.value ?? 'army'} size={24} />}
    </span>
    <div className="post-author">
      <strong>{name}</strong>
      {detail && <span>{detail}</span>}
      <span className="post-time">{time}</span>
    </div>
    {label && <span className="post-label" style={{color}}>{label}</span>}
    {children}
  </div>
}
