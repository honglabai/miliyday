"use client"
import React from 'react'

export default function NextMilestoneBadge({ label, date, daysLeft }:{ label:string; date: string; daysLeft:number|null }){
  return (
    <button className="inline-flex min-w-0 flex-wrap items-center gap-1 bg-white border rounded-md px-1.5 py-1 shadow-sm text-base" title={`${label} - ${date}`}>
      <div className="flex min-w-0 flex-col text-left">
        <span className="text-sm text-gray-500">{label}</span>
        <span className="text-base font-medium text-gray-800">{date}</span>
      </div>
      <div className="text-sm text-indigo-600 font-semibold">{daysLeft!==null? (daysLeft>0?`D-${daysLeft}`:'지남') : '—'}</div>
    </button>
  )
}
