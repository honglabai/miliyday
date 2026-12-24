"use client"
import React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from './AuthProvider'

interface NavItem {
    href: string
    label: string
    icon: React.ReactNode
    matchPaths: string[]
}

const navItems: NavItem[] = [
    {
        href: '/',
        label: '홈',
        matchPaths: ['/', '/service'],
        icon: '🏠',
    },
    {
        href: '/salary',
        label: '월급/적금',
        matchPaths: ['/salary'],
        icon: '💰',
    },
    {
        href: '/vacation',
        label: '휴가관리',
        matchPaths: ['/vacation'],
        icon: '🗓️',
    },
    {
        href: '/board',
        label: '커뮤니티',
        matchPaths: ['/board', '/benefits', '/share'],
        icon: '👥',
    },
    {
        href: '/market',
        label: '슬병PX',
        matchPaths: ['/market'],
        icon: '🛒',
    },
]


export default function BottomNav() {
    const pathname = usePathname()
    const router = useRouter()
    const {user} = useAuth()

    return (
        <nav
            aria-label="메인 내비게이션"
            style={{
                position: 'fixed',
                bottom: 0, left: 0, right: 0, zIndex: 50,
                height: 'var(--nav-height)',
                background: 'rgba(255,255,255,0.95)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                borderTop: '1px solid rgba(0,0,0,0.06)',
                display: 'flex', flexDirection: 'row',
                alignItems: 'stretch',
                padding: '0 2px',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                boxShadow: '0 -4px 20px rgba(0,0,0,0.04)',
            }}
        >
            {navItems.map((item) => {
                const isActive = item.matchPaths.includes(pathname)

                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        className="mili-bottom-link"
                        aria-current={isActive ? 'page' : undefined}
                        onClick={event => {
                            if (item.href !== '/board' || isActive || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                            try {
                                const previous = sessionStorage.getItem('mili-community-tab:'+(user?.id ?? 'guest'))
                                if (previous?.startsWith('/board?')) {
                                    event.preventDefault()
                                    router.push(previous,{scroll:false})
                                }
                            } catch { /* default link remains usable */ }
                        }}
                        style={{ color: isActive ? '#0f172a' : '#526075', fontWeight: isActive ? 700 : 600 }}
                    >
                        <span className="mili-bottom-icon" aria-hidden="true">{item.icon}</span>
                        <span className="mili-bottom-label">{item.label}</span>
                    </Link>
                )
            })}
        </nav>
    )
}
