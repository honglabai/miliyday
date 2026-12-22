"use client"
import { useEffect, useRef } from 'react'

export default function BadgeEarn({ percent }:{ percent:number }){
  const earned = useRef(new Set<number>())
  useEffect(()=>{
    const milestones = [25,50,75]
    milestones.forEach(m=>{
      if(percent>=m && !earned.current.has(m)){
        earned.current.add(m)
        setTimeout(()=>{
          alert(`축하합니다! ${m}% 달성 배지 획득`)
        },200)
      }
    })
  },[percent])

  return null
}
