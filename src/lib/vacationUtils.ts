import { koreaDate } from './serviceTime'
import type { Branch } from '@/components/RankIcon'
import { createClient } from '@/lib/supabase'

/**
 * 휴가 종류
 */
export type VacationType = 'regular' | 'reward' | 'consolation' | 'petition' | 'other'

export const VACATION_TYPES: { value: VacationType; label: string; emoji: string; color: string }[] = [
  { value: 'regular', label: '정기휴가', emoji: '🏖️', color: '#3b82f6' },
  { value: 'reward', label: '포상휴가', emoji: '🏆', color: '#f59e0b' },
  { value: 'consolation', label: '위로휴가', emoji: '💚', color: '#10b981' },
  { value: 'petition', label: '청원휴가', emoji: '📋', color: '#8b5cf6' },
  { value: 'other', label: '기타', emoji: '📌', color: '#6b7280' },
]

/**
 * 군종별 기본 정기휴가 일수
 */
export const DEFAULT_REGULAR_DAYS: Record<Branch, number> = {
  army: 24,
  navy: 24,
  airforce: 24,
  marines: 24,
  katusa: 24,
}

/**
 * 군종별 포상휴가 상한
 */
export const MAX_REWARD_DAYS: Record<Branch, number> = {
  army: 16,
  navy: 17,
  airforce: 18,
  marines: 16,
  katusa: 16,
}

export interface VacationRecord {
  id: string
  type: VacationType
  title: string
  startDate: string  // YYYY-MM-DD
  endDate: string    // YYYY-MM-DD
  days: number
  memo?: string
}

export interface VacationBudget {
  type: VacationType
  total: number
  used: number
  remaining: number
}

// ── Supabase-backed CRUD ──

export async function loadVacationRecords(userId?: string, shared = false): Promise<VacationRecord[]> {
  if (!userId) return []
  const supabase = createClient()
  const { data, error } = shared
    ? await supabase.rpc('shared_vacations', { soldier: userId })
    : await supabase.from('vacation_records').select('*')
    .eq('user_id', userId)
    .order('start_date', { ascending: true })

  if (error || !data) throw new Error('휴가 목록을 가져오지 못했습니다.')
  return data.map((r: {id:string; type:string; title:string; start_date:string; end_date:string; days:number; memo?:string}) => ({
    id: r.id,
    type: r.type as VacationType,
    title: r.title,
    startDate: r.start_date,
    endDate: r.end_date,
    days: r.days,
    memo: r.memo || undefined,
  }))
}

export async function addVacationRecord(userId: string, record: Omit<VacationRecord, 'id'>): Promise<VacationRecord | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('vacation_records')
    .insert({
      user_id: userId,
      type: record.type,
      title: record.title,
      start_date: record.startDate,
      end_date: record.endDate,
      days: record.days,
      memo: record.memo || null,
    })
    .select()
    .single()

  if (error || !data) return null
  return {
    id: data.id,
    type: data.type as VacationType,
    title: data.title,
    startDate: data.start_date,
    endDate: data.end_date,
    days: data.days,
    memo: data.memo || undefined,
  }
}

/**
 * 심층 방어: 소유자 조건을 클라이언트에서도 건다.
 * RLS 가 최종 방어선이지만, 정책이 잘못 열려 있을 때 id 만으로 남의 기록을
 * 지울 수 있는 상태를 만들지 않는다.
 */
export async function deleteVacationRecord(recordId: string, userId: string): Promise<boolean> {
  if (!userId) return false
  const supabase = createClient()
  const { error } = await supabase
    .from('vacation_records')
    .delete()
    .eq('id', recordId)
    .eq('user_id', userId).select('id').single()
  return !error
}

// ── Vacation Budgets ──

export function getDefaultBudgets(branch: Branch): Record<VacationType, number> {
  return {
    regular: DEFAULT_REGULAR_DAYS[branch],
    reward: 0,
    consolation: 0,
    petition: 0,
    other: 0,
  }
}

export async function loadVacationBudgets(userId: string | undefined, branch: Branch, shared = false): Promise<Record<VacationType, number>> {
  if (!userId) return getDefaultBudgets(branch)
  const supabase = createClient()
  const { data, error } = shared
    ? await supabase.rpc('shared_budget', { soldier: userId })
    : await supabase.from('vacation_budgets').select('*')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw new Error('휴가 예산을 가져오지 못했습니다.')
  if (!data) return getDefaultBudgets(branch)
  return {
    regular: data.regular,
    reward: data.reward,
    consolation: data.consolation,
    petition: data.petition,
    other: data.other,
  }
}

export async function saveVacationBudgets(userId: string, budgets: Record<VacationType, number>): Promise<boolean> {
  const supabase = createClient()
  const { error } = await supabase
    .from('vacation_budgets')
    .upsert({
      user_id: userId,
      regular: budgets.regular,
      reward: budgets.reward,
      consolation: budgets.consolation,
      petition: budgets.petition,
      other: budgets.other,
    }, { onConflict: 'user_id' })
  return !error
}

export function daysBetweenInclusive(start: string, end: string): number {
  const diff = Date.parse(end) - Date.parse(start)
  return Number.isFinite(diff) && diff >= 0 ? Math.floor(diff / 86400000) + 1 : 0
}

export function vacationTotals(records: VacationRecord[], now = new Date()) {
  const today = Date.parse(koreaDate(now))
  const empty = () => ({ regular: 0, reward: 0, consolation: 0, petition: 0, other: 0 })
  const used = empty(), planned = empty(), booked = empty()
  const seen = new Set<number>()
  for (const r of records) {
    const end = Date.parse(r.endDate)
    for (let time = Date.parse(r.startDate); time <= end; time += 86400000) {
      if (seen.has(time)) continue
      seen.add(time)
      booked[r.type]++
      if (time <= today) used[r.type]++
      else planned[r.type]++
    }
  }
  return { used, planned, booked }
}

export function calcUsedDays(records: VacationRecord[]) {
  return vacationTotals(records).booked
}

export function nextVacationDDay(records: VacationRecord[], now = new Date()) {
  const today = koreaDate(now)
  const record = records.filter(r => r.endDate >= today && r.startDate <= r.endDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0]
  return record ? { days: Math.max(0, daysBetweenInclusive(today, record.startDate) - 1), record } : null
}
