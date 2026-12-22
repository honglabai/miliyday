import { test, expect } from '@playwright/test'
import { calcAutoRank, getPromotionDates, PROMOTION_MONTHS } from '@/lib/rankUtils'
import { SERVICE_MONTHS } from '@/components/RankIcon'
import { calcMonthlySalaries, calcTotalSalary, calcSavings, SALARY_BY_RANK, SAVINGS } from '@/lib/salaryUtils'
import { daysBetweenInclusive, vacationTotals, calcUsedDays, nextVacationDDay, type VacationRecord } from '@/lib/vacationUtils'

// 브라우저를 띄우지 않는 순수 함수 테스트. page 픽스처를 쓰지 않으므로 크롬은 기동되지 않는다.

// ── 복무기간 상수 ──────────────────────────────────────────────
test('복무기간이 군종별 현행 기준과 일치한다', () => {
  expect(SERVICE_MONTHS.army).toBe(18)
  expect(SERVICE_MONTHS.marines).toBe(18)
  expect(SERVICE_MONTHS.katusa).toBe(18)
  expect(SERVICE_MONTHS.navy).toBe(20)
  expect(SERVICE_MONTHS.airforce).toBe(21)
})

// ── 진급 계산 ─────────────────────────────────────────────────
test('한국 날짜 기준 월말과 자정의 진급 경계', () => {
  const rank = (date: string) => calcAutoRank('2026-02-01', 'army', new Date(date + '+09:00'))
  expect(rank('2026-09-30T23:59:59')).toBe(2)
  expect(rank('2026-10-01T00:00:00')).toBe(3)
  expect(rank('2026-10-31T10:00:00')).toBe(3)
  expect(rank('2027-04-01T00:00:00')).toBe(4)
})

test('calcAutoRank: 입대일 미입력/미래 입대일은 이병', () => {
  expect(calcAutoRank('', 'army')).toBe(1)
  const future = new Date(); future.setMonth(future.getMonth() + 3)
  expect(calcAutoRank(future.toISOString().slice(0, 10), 'army')).toBe(1)
})

test('getPromotionDates: 입대일 기준 상대 개월로 산출된다', () => {
  const d = getPromotionDates('2026-03-15', 'army')!
  expect(d.private2.toISOString().slice(0, 10)).toBe('2026-03-15')
  expect(d.private1.toISOString().slice(0, 10)).toBe('2026-05-15')  // +2
  expect(d.corporal.toISOString().slice(0, 10)).toBe('2026-11-15')  // +8
  expect(d.sergeant.toISOString().slice(0, 10)).toBe('2027-05-15')  // +14
  expect(getPromotionDates('', 'army')).toBeNull()
})

test('진급 기준은 현재 전 군종 동일하다 (달라지면 이 테스트부터 고칠 것)', () => {
  const base = PROMOTION_MONTHS.army
  for (const b of ['navy', 'airforce', 'marines', 'katusa'] as const) {
    expect(PROMOTION_MONTHS[b]).toEqual(base)
  }
})

// ── 월급 ──────────────────────────────────────────────────────
test('calcMonthlySalaries: 복무 개월수만큼 생성되고 계급별 월급이 매핑된다', () => {
  const rows = calcMonthlySalaries('2026-03-15', 'army')
  expect(rows).toHaveLength(SERVICE_MONTHS.army)
  expect(rows[0].rank).toBe(1)
  expect(rows[0].salary).toBe(SALARY_BY_RANK[1])
  expect(rows[2].rank).toBe(2)   // 2개월차 일병
  expect(rows[8].rank).toBe(3)   // 8개월차 상병
  expect(rows[14].rank).toBe(4)  // 14개월차 병장
  expect(rows.at(-1)!.rank).toBe(4)
})

test('calcTotalSalary: 육군 18개월 총 월급 (2026년 기준 단가)', () => {
  const total = calcTotalSalary(calcMonthlySalaries('2026-03-15', 'army'))
  // 이병 2 + 일병 6 + 상병 6 + 병장 4
  const expected = 750000 * 2 + 960000 * 6 + 1200000 * 6 + 1500000 * 4
  expect(total).toBe(expected)
})

test('calcMonthlySalaries: 입대일 없으면 빈 배열', () => {
  expect(calcMonthlySalaries('', 'army')).toEqual([])
})

// ── 장병내일준비적금 ────────────────────────────────────────────
test('calcSavings: 원금과 정부 매칭지원금은 1:1이다', () => {
  const r = calcSavings(500000, 18)
  expect(r.totalPrincipal).toBe(500000 * 18)
  expect(r.matchingAmount).toBe(r.totalPrincipal * SAVINGS.MATCHING_RATIO)
  expect(r.totalAmount).toBe(r.totalPrincipal + r.matchingAmount + r.interest)
})

test('지원금 제외 월 단리와 월말 입대 월급 달력', () => {
  expect(calcSavings(550000, 18)).toMatchObject({interest: 391875, totalAmount: 20191875})
  expect(calcSavings(500000, 18).interest).toBe(356250)
  for (const branch of ['army','navy','airforce'] as const) {
    expect(calcMonthlySalaries('2026-01-31', branch).map(row => row.label))
      .toEqual(Array.from({length: SERVICE_MONTHS[branch]}, (_, i) =>
        String(2026 + Math.floor(i / 12)) + '.' + String(1 + i % 12).padStart(2, '0')))
  }
})

// ── 휴가 ──────────────────────────────────────────────────────
test('daysBetweenInclusive: 시작일과 종료일을 모두 포함한다', () => {
  expect(daysBetweenInclusive('2026-08-01', '2026-08-01')).toBe(1)
  expect(daysBetweenInclusive('2026-08-01', '2026-08-03')).toBe(3)
  expect(daysBetweenInclusive('2026-08-30', '2026-09-02')).toBe(4) // 월 경계
})

test('calcUsedDays: 휴가 종류별로 합산된다', () => {
  const recs: VacationRecord[] = [
    { id: '1', type: 'regular', title: 'a', startDate: '2026-08-01', endDate: '2026-08-03', days: 3 },
    { id: '2', type: 'regular', title: 'b', startDate: '2026-09-01', endDate: '2026-09-02', days: 2 },
    { id: '3', type: 'reward', title: 'c', startDate: '2026-10-01', endDate: '2026-10-04', days: 4 },
  ]
  const used = calcUsedDays(recs)
  expect(used.regular).toBe(5)
  expect(used.reward).toBe(4)
  expect(used.consolation).toBe(0)
})

test('한국 날짜 출발일, 역순, 중복과 예정 일수', () => {
  const now = new Date('2026-06-01T14:00:00+09:00')
  const record = (startDate: string, endDate = startDate): VacationRecord =>
    ({id: startDate, type: 'regular', title: '', startDate, endDate, days: daysBetweenInclusive(startDate, endDate)})
  for (const days of [0,1,2]) expect(nextVacationDDay([record('2026-06-0' + (days+1))], now)?.days).toBe(days)
  expect(daysBetweenInclusive('2026-06-02','2026-06-01')).toBe(0)
  const records = [record('2026-05-30','2026-06-02'), record('2026-06-02','2026-06-03')]
  const { used, planned, booked } = vacationTotals(records, now)
  expect([used.regular, planned.regular, 24 - booked.regular]).toEqual([3,2,19])
  expect(nextVacationDDay([],now)).toBeNull()
})
