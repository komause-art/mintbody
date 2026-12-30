import { describe, expect, it } from 'vitest'
import { mergeHealth } from '../healthMerge'
import { reminderTimes } from '../reminders'
import { createEmptyRecord, createSampleState, validateAndNormalizeState } from '../storage'

describe('健康データの取り込み', () => {
  const records = { '2026-12-30': { ...createEmptyRecord('2026-12-30'), weight: 60 } }
  it('手入力の体重は残し、歩数は取り込む', () => {
    const next = mergeHealth(records, { '2026-12-30': { weight: 70, steps: 5000 } })
    expect(next['2026-12-30']).toMatchObject({ weight: 60, steps: 5000 })
  })
  it('変化がなければ同じオブジェクトを返す', () => {
    expect(mergeHealth(records, { '2026-12-30': { steps: 0 }, '2026-12-29': {} })).toBe(records)
  })
  it('バックアップから復元しても歩数が残る', () => {
    const state = createSampleState('2026-12-30')
    state.records['2026-12-30'].steps = 8000
    const restored = validateAndNormalizeState(JSON.parse(JSON.stringify(state)))
    expect(restored.ok && restored.state.records['2026-12-30'].steps).toBe(8000)
  })
})

describe('通知の予約', () => {
  const noon = new Date(2026, 11, 30, 12, 0)
  it('夕ごはん記録済みなら今日は鳴らさない', () => {
    expect(reminderTimes(noon, false)).toHaveLength(7)
    expect(reminderTimes(noon, true)[0].getDate()).toBe(31)
  })
  it('時刻を過ぎていたら翌日から', () => {
    expect(reminderTimes(new Date(2026, 11, 30, 21, 0), false)).toHaveLength(6)
  })
})
