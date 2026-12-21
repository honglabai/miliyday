"use client"
import { useEffect } from 'react'

export function useModal(open: boolean, close: (open: boolean) => void, busy = false) {
  useEffect(() => {
    if (!open) return
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
    if (!dialog) return
    const previous = document.activeElement
    const controls = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:enabled,input:enabled:not([type=hidden]),select:enabled,textarea:enabled,a[href]'
    )).filter(el => el.getClientRects().length)
    controls()[0]?.focus()
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) close(false)
      if (event.key !== 'Tab') return
      const list = controls()
      const first = list[0], last = list.at(-1)
      if (event.shiftKey && first === document.activeElement) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && last === document.activeElement) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown',key)
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [open, close, busy])
}
