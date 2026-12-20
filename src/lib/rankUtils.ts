import { koreaDate } from './serviceTime'
import type { Branch, RankLevel } from '@/components/RankIcon'

/**
 * Korean military standard promotion schedule (months from enlistment)
 * 입대 후 2, 8, 14개월
 * Total differs by branch but promotion timeline is the same.
 */
export const PROMOTION_MONTHS: Record<Branch, { toPrivate1: number; toCorporal: number; toSergeant: number }> = {
    army: { toPrivate1: 2, toCorporal: 8, toSergeant: 14 },
    navy: { toPrivate1: 2, toCorporal: 8, toSergeant: 14 },
    airforce: { toPrivate1: 2, toCorporal: 8, toSergeant: 14 },
    marines: { toPrivate1: 2, toCorporal: 8, toSergeant: 14 },
    katusa: { toPrivate1: 2, toCorporal: 8, toSergeant: 14 },
}

/**
 * Calculate auto-rank based on enlistment date and branch.
 * Returns the rank level (1-4) that the soldier should be at.
 */
export function calcAutoRank(enlistDate: string, branch: Branch, now = new Date()): RankLevel {
    const dates = getPromotionDates(enlistDate, branch)
    if (!dates) return 1
    const today = new Date(koreaDate(now))
    if (today >= dates.sergeant) return 4
    if (today >= dates.corporal) return 3
    if (today >= dates.private1) return 2
    return 1
}

/** Labels for ranks */
export const RANK_LABELS: Record<RankLevel, string> = {
    1: '이등병',
    2: '일병',
    3: '상병',
    4: '병장',
}

/**
 * Get promotion dates for all ranks given an enlistment date.
 */
export function getPromotionDates(enlistDate: string, branch: Branch) {
    if (!enlistDate) return null
    const enlist = new Date(enlistDate)
    const p = PROMOTION_MONTHS[branch]

    const addMonths = (d: Date, m: number) => {
        const result = new Date(d)
        result.setUTCMonth(result.getUTCMonth() + m)
        return result
    }

    return {
        private2: enlist,
        private1: addMonths(enlist, p.toPrivate1),
        corporal: addMonths(enlist, p.toCorporal),
        sergeant: addMonths(enlist, p.toSergeant),
    }
}
