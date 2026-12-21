"use client"
import React, { useEffect, useState, useMemo } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import BottomNav from '@/components/BottomNav'
import RankIcon, { type Branch, type RankLevel } from '@/components/RankIcon'
import { calcAutoRank, RANK_LABELS } from '@/lib/rankUtils'

export default function AppShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const router = useRouter()
    const { user, profile, loading, isGuest, pendingRequests } = useAuth()
    const [checked, setChecked] = useState(false)

    const isOnboarding = pathname === '/onboarding'
    const isCallback = pathname.startsWith('/auth/')
    const isMarket = pathname === '/market'

    // 인증 게이트. router.replace 라는 외부 시스템 호출과 통과 여부(checked)를 함께 결정하므로
    // effect 가 구조적으로 맞다. checked 는 한 번 true 가 되면 유지되는 sticky 값이라
    // 렌더 중 파생 계산으로 바꾸면 세션이 끊길 때 리다이렉트 도중 화면이 스플래시로 되돌아가는 등
    // 동작이 달라진다. 그래서 규칙을 끄고 현재 흐름을 유지한다.
    useEffect(() => {
        if (loading) return
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (isOnboarding || isCallback) { setChecked(true); return }

        const isLoggedIn = !!user || isGuest
        const isFullyOnboarded = (isGuest && !!profile) || (user && profile?.privacy_policy_agreed)
        
        if (!isLoggedIn || !isFullyOnboarded) {
            const target = window.location.pathname + window.location.search
            if (target !== '/') sessionStorage.setItem('mili_return', target)
            router.replace('/onboarding')
            return
        }
        setChecked(true)
    }, [loading, user, profile, isGuest, isOnboarding, isCallback, router])

    // Derive header profile data from AuthProvider's profile (single source of truth)
    const headerProfile = useMemo(() => {
        if (!profile) return null
        const userType = profile.user_type || 'soldier'
        const branch = (profile.branch as Branch) || 'army'
        const enlistDate = profile.enlist_date || ''
        const autoRank = enlistDate ? calcAutoRank(enlistDate, branch) : (profile.rank_level as RankLevel || 1)
        
        const typeLabelMap: Record<string, string> = {
            soldier: '',
            girlfriend: '여자친구',
            family: '가족',
            friend: '친구'
        }

        return {
            name: profile.display_name || '',
            nickname: profile.nickname || '',
            avatar_url: profile.avatar_url || '',
            branch,
            rank: (profile.rankOverride ?? autoRank) as RankLevel,
            userType,
            typeLabel: profile.relationship || typeLabelMap[userType] || ''
        }
    }, [profile])

    if (loading || (!checked && !isOnboarding && !isCallback)) {
        return (
            <div style={{
                minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: '#f0f4ff',
            }}>
                <div style={{ fontSize: '24px', fontWeight: 800, color: '#0f172a' }}>슬기로운 병영생활</div>
            </div>
        )
    }

    if (isOnboarding || isCallback) return <>{children}</>

    if (!profile || (!isGuest && (!user || !profile.privacy_policy_agreed))) return null

    const branchColor = headerProfile ? ({
        army: '#2d5016', navy: '#1a365d', airforce: '#4a1d96', marines: '#991b1b', katusa: '#967117'
    }[headerProfile.branch]) : '#0f172a'

    return (
        <div style={{ minHeight: '100dvh', height: isMarket ? '100dvh' : undefined, paddingBottom: isMarket ? 'var(--nav-height)' : undefined, display: 'flex', flexDirection: 'column', background: '#f0f4ff' }}>
            <header style={{
                position: 'sticky', top: 0, zIndex: 40,
                flexShrink: 0,
                background: '#ffffff', borderBottom: '1px solid #e5e7eb',
                padding: '5px 8px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
            }}>
                <h1 style={{
                    margin: 0, fontSize: '20px', fontWeight: 700,
                    color: '#0f172a', letterSpacing: '-0.02em', minWidth: 0,
                }}>슬기로운 병영생활</h1>

                {headerProfile && headerProfile.name ? (
                    <button aria-label="내 프로필 열기"
                        onClick={() => router.push('/mypage')}
                        style={{
                        display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, maxWidth: '40%',
                        padding: '3px 5px 3px 4px',
                        background: `${branchColor}0a`, borderRadius: '20px',
                        border: `1px solid ${branchColor}18`,
                        cursor: 'pointer',
                        position: 'relative',
                    }}>
                        {headerProfile.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={headerProfile.avatar_url} alt="" style={{
                                width: '22px', height: '22px', borderRadius: '50%', objectFit: 'cover',
                            }} />
                        ) : (
                            <RankIcon 
                                level={headerProfile.userType === 'soldier' ? headerProfile.rank : 1} 
                                branch={headerProfile.userType === 'soldier' ? headerProfile.branch : 'army'} 
                                size={22} 
                            />
                        )}
                        <span style={{ fontSize: '14px', fontWeight: 700, color: branchColor, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {headerProfile.nickname || (
                                headerProfile.userType === 'soldier' 
                                ? `${RANK_LABELS[headerProfile.rank]} ${headerProfile.name}`
                                : `${headerProfile.typeLabel} ${headerProfile.name}`
                            )}
                        </span>
                        {pendingRequests > 0 && (
                            <span style={{
                                position: 'absolute', top: '-4px', right: '-4px',
                                width: '18px', height: '18px', borderRadius: '50%',
                                background: '#ef4444', color: '#fff',
                                fontSize: '10px', fontWeight: 800,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                border: '2px solid #fff',
                            }}>{pendingRequests > 9 ? '9+' : pendingRequests}</span>
                        )}
                    </button>
                ) : (
                    <button
                        onClick={() => router.push('/onboarding')}
                        style={{
                            fontSize: '14px', fontWeight: 700, color: '#2d5016',
                            background: '#2d50160a', border: '1px solid #2d501618',
                            padding: '4px 6px', borderRadius: '20px', cursor: 'pointer',
                        }}
                    >
                        로그인
                    </button>
                )}
            </header>

            <main style={{ flex: 1, minHeight: isMarket ? 0 : undefined, display: isMarket ? 'flex' : undefined, padding: isMarket ? 0 : '12px 10px calc(var(--nav-height) + 16px)', maxWidth: '100%', overflowX: 'hidden' }}>
                {children}
            </main>

            <BottomNav />
        </div>
    )
}
