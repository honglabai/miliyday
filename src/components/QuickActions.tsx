"use client"
import { calendarStart } from '@/lib/serviceTime'

function downloadICS(date: string) {
  const dtStart = calendarStart(date)
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0,15) + 'Z'
  const ics = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Miliyday//KO','BEGIN:VEVENT',
    'UID:discharge-' + date + '@miliyday-fawn.vercel.app','DTSTAMP:' + stamp,
    'DTSTART:' + dtStart,'DURATION:PT1H','SUMMARY:전역일','END:VEVENT','END:VCALENDAR',''].join('\r\n')
  const url = URL.createObjectURL(new Blob([ics], {type:'text/calendar;charset=utf-8'}))
  const a = document.createElement('a')
  a.href = url
  a.download = '전역일.ics'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function QuickActions({ dischargeDate }: { dischargeDate: string }) {
  return <button className="mili-action" onClick={() => downloadICS(dischargeDate)}>전역일 캘린더에 추가</button>
}
