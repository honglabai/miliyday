"use client"
import Link from 'next/link'
import { useState } from 'react'
import ServiceSummary from '@/components/ServiceSummary'
import MiliDDay from '@/components/MiliDDay'
import { BRANCHES, type Branch } from '@/components/RankIcon'

export default function ServicePage() {
  const [branch, setBranch] = useState<Branch>('army')
  const [date, setDate] = useState('')
  return <div className="mili-stack">
    <div className="mili-row"><h2>복무현황</h2><Link className="mili-minor" href="/">홈으로</Link></div>
    <ServiceSummary detail />
    <details className="mili-panel">
      <summary>전역일 계산기</summary>
      <p>계산 결과는 프로필에 저장되지 않습니다.</p>
      <div className="mili-row">
        <select aria-label="군종" value={branch} onChange={e => setBranch(e.target.value as Branch)}>
          {BRANCHES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
        </select>
        <input aria-label="가상 입대일" type="date" min="1900-01-01" max="2100-12-31" value={date}
          onChange={e => setDate(e.target.value)} />
      </div>
      {date && <MiliDDay key={branch+date} enlistmentDate={date} branch={branch} />}
    </details>
  </div>
}
