import { markBackupDone } from './backup'
import { isNativeApp, writeBackupFile } from './native'
import { CONDITION_TAGS } from '../types'
import type {
  AppState,
  ConditionTag,
  DailyRecord,
  ExerciseEntry,
  FavoriteMeal,
  MealCategory,
  MealEntry,
  UserProfile,
  UserPrefs,
} from '../types'
import { addDays, diffDays, getTodayKey, isValidDateKey } from './dates'
import { DEFAULT_GEMINI_MODEL, normalizeGeminiModel } from './gemini'

export const STORAGE_KEY = 'mintbody_v2_state'
export const BROKEN_BACKUP_KEY = 'mintbody_v2_state_broken'

export function createEmptyRecord(date: string): DailyRecord {
  return {
    date,
    meals: [],
    exercises: [],
    conditionTags: [],
  }
}

export function createId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

export function createSampleState(todayKey = getTodayKey()): AppState {
  const startDate = addDays(todayKey, -20)
  // Ambitious target date (75 days out) so target intake falls gently below BMR,
  // allowing the user to immediately test the 1-tap safe target date adjustment (#7).
  const targetDate = addDays(todayKey, 72)

  const profile: UserProfile = {
    name: 'ゲスト',
    gender: 'female',
    age: 31,
    heightCm: 162,
    initialWeight: 64.0,
    targetWeight: 56.0,
    startDate,
    targetDate,
    activityLevel: 'light',
  }

  // Realistic fluctuating daily weights showing noise around a downward trend
  const weightSeries = [
    64.0, 63.8, 64.1, 63.7, 63.5, 63.6, 63.3,
    63.2, 63.8, 63.5, 63.1, 62.9, 63.0, 62.7,
    62.6, 62.8, 62.4, 62.5, 62.3, 62.4, 62.2,
  ]

  const records: Record<string, DailyRecord> = {}

  for (let i = 0; i <= 20; i++) {
    const date = addDays(startDate, i)
    const weight = weightSeries[i]
    const rec: DailyRecord = {
      date,
      weight,
      meals: [],
      exercises: [],
      conditionScore: 4,
      conditionTags: [],
    }

    if (i === 2) {
      rec.conditionScore = 3
      rec.conditionTags = ['睡眠不足']
      rec.conditionNote = '少し寝不足でむくみ気味'
    } else if (i === 5) {
      rec.conditionScore = 4
      rec.conditionTags = ['快腸', '運動あり']
      rec.exercises = [{ id: createId('ex'), name: 'ウォーキング', minutes: 35, kcal: 130, createdAt: `${date}T19:00:00Z` }]
    } else if (i === 8) {
      rec.conditionScore = 2
      rec.conditionTags = ['外食・飲み会', 'むくみ']
      rec.conditionNote = '送別会で塩分多め、翌日は水分調整でOK'
      rec.meals = [
        { id: createId('m'), name: 'オートミールとギリシャヨーグルト', kcal: 320, protein: 18, fat: 6, carbs: 46, category: 'breakfast', source: 'manual', createdAt: `${date}T08:00:00Z` },
        { id: createId('m'), name: '鶏胸肉サラダボウル', kcal: 420, protein: 35, fat: 12, carbs: 38, category: 'lunch', source: 'manual', createdAt: `${date}T12:30:00Z` },
        { id: createId('m'), name: '居酒屋コース（外食）', kcal: 1180, protein: 48, fat: 52, carbs: 110, category: 'dinner', source: 'manual', createdAt: `${date}T20:00:00Z` },
      ]
    } else if (i === 11) {
      rec.conditionScore = 3
      rec.conditionTags = ['ストレス', '睡眠不足']
      rec.conditionNote = '締め切り前でおやつが欲しくなった'
    } else if (i === 14) {
      rec.conditionScore = 5
      rec.conditionTags = ['快腸', '運動あり']
      rec.exercises = [{ id: createId('ex'), name: '早歩き', minutes: 30, kcal: 142, createdAt: `${date}T18:30:00Z` }]
    } else if (i === 15) {
      rec.conditionScore = 3
      rec.conditionTags = ['むくみ']
    } else if (i === 17) {
      rec.conditionScore = 4
      rec.conditionTags = ['運動あり']
      rec.exercises = [{ id: createId('ex'), name: '筋トレ', minutes: 25, kcal: 118, createdAt: `${date}T20:00:00Z` }]
    } else if (i === 19) {
      // Yesterday: rich meals so "昨日の食事をコピー" works meaningfully
      rec.conditionScore = 4
      rec.conditionTags = ['快腸']
      rec.meals = [
        { id: createId('m'), name: '全粒粉トーストとゆで卵', kcal: 340, protein: 17, fat: 11, carbs: 42, category: 'breakfast', source: 'manual', createdAt: `${date}T07:45:00Z` },
        { id: createId('m'), name: '焼き鮭と雑穀米の和定食', kcal: 540, protein: 32, fat: 15, carbs: 64, category: 'lunch', source: 'manual', createdAt: `${date}T12:20:00Z` },
        { id: createId('m'), name: '豆腐と豚しゃぶの具だくさん鍋', kcal: 460, protein: 34, fat: 18, carbs: 36, category: 'dinner', source: 'manual', createdAt: `${date}T19:15:00Z` },
      ]
      rec.exercises = [
        { id: createId('ex'), name: 'ウォーキング', minutes: 25, kcal: 91, createdAt: `${date}T18:20:00Z` },
      ]
    } else if (i === 20) {
      // Today: intake slightly above target (>400 kcal remaining) to demonstrate realistic split suggestion (#8)
      rec.conditionScore = 4
      rec.conditionTags = ['快腸']
      rec.meals = [
        { id: createId('m'), name: 'バナナ豆乳スムージー', kcal: 290, protein: 13, fat: 7, carbs: 42, category: 'breakfast', source: 'favorite', createdAt: `${date}T08:05:00Z` },
        { id: createId('m'), name: 'チキン南蛮弁当', kcal: 780, protein: 31, fat: 34, carbs: 86, category: 'lunch', source: 'manual', createdAt: `${date}T12:40:00Z` },
        { id: createId('m'), name: 'カルボナーラ（ハーフ）＆サラダ', kcal: 610, protein: 22, fat: 28, carbs: 66, category: 'dinner', source: 'manual', createdAt: `${date}T19:10:00Z` },
      ]
    } else {
      rec.meals = [
        { id: createId('m'), name: 'プロテイン＆バナナ', kcal: 260, protein: 22, fat: 3, carbs: 34, category: 'breakfast', source: 'favorite', createdAt: `${date}T08:00:00Z` },
        { id: createId('m'), name: '鶏胸肉サラダボウル', kcal: 450, protein: 36, fat: 14, carbs: 42, category: 'lunch', source: 'manual', createdAt: `${date}T12:30:00Z` },
        { id: createId('m'), name: '焼き魚と味噌汁の定食', kcal: 560, protein: 31, fat: 18, carbs: 62, category: 'dinner', source: 'manual', createdAt: `${date}T19:30:00Z` },
      ]
    }

    records[date] = rec
  }

  const favorites: FavoriteMeal[] = [
    {
      id: createId('fav'),
      name: 'バナナ豆乳スムージー',
      kcal: 290,
      protein: 13,
      fat: 7,
      carbs: 42,
      category: 'breakfast',
      createdAt: `${startDate}T08:00:00Z`,
    },
    {
      id: createId('fav'),
      name: '鶏胸肉サラダボウル',
      kcal: 420,
      protein: 35,
      fat: 12,
      carbs: 38,
      category: 'lunch',
      createdAt: `${startDate}T12:00:00Z`,
    },
    {
      id: createId('fav'),
      name: '焼き鮭と雑穀米の和定食',
      kcal: 540,
      protein: 32,
      fat: 15,
      carbs: 64,
      category: 'dinner',
      createdAt: `${startDate}T19:00:00Z`,
    },
    {
      id: createId('fav'),
      name: 'ギリシャヨーグルト（無糖）',
      kcal: 120,
      protein: 12,
      fat: 4,
      carbs: 8,
      category: 'snack',
      createdAt: `${startDate}T15:30:00Z`,
    },
  ]

  return {
    version: 2,
    profile,
    settings: {
      geminiApiKey: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
    },
    records,
    favorites,
    isSampleData: true,
  }
}

// Sample entries carry hand-written timestamps (no milliseconds); real ones come from toISOString().
const SAMPLE_STAMP = /T\d{2}:\d{2}:00Z$/

/** Remove the demo records and favorites while keeping everything the user entered. */
export function stripSampleData(state: AppState): AppState {
  // Find the demo's first day: the record date from which its weights line up best.
  const reference = Object.values(createSampleState('2000-01-21').records)
  let start = ''
  let best = 0
  for (const key of Object.keys(state.records)) {
    const score = reference.filter((r, i) => state.records[addDays(key, i)]?.weight === r.weight).length
    if (score > best) {
      best = score
      start = key
    }
  }

  const records: Record<string, DailyRecord> = {}
  for (const [date, rec] of Object.entries(state.records)) {
    const demo = start ? reference[diffDays(start, date)] : undefined
    const sameTags = demo && rec.conditionTags.join() === demo.conditionTags.join()
    const next: DailyRecord = {
      date,
      weight: demo && rec.weight === demo.weight ? undefined : rec.weight,
      meals: rec.meals.filter((m) => !SAMPLE_STAMP.test(m.createdAt)),
      exercises: rec.exercises.filter((e) => !SAMPLE_STAMP.test(e.createdAt)),
      conditionScore: demo && rec.conditionScore === demo.conditionScore ? undefined : rec.conditionScore,
      conditionTags: sameTags ? [] : rec.conditionTags,
      conditionNote: demo && rec.conditionNote === demo.conditionNote ? undefined : rec.conditionNote,
      ...healthFields(rec),
    }
    const hasData =
      next.weight !== undefined ||
      next.meals.length > 0 ||
      next.exercises.length > 0 ||
      next.conditionScore !== undefined ||
      next.conditionTags.length > 0 ||
      Boolean(next.conditionNote) ||
      Object.keys(healthFields(next)).length > 0
    if (hasData) records[date] = next
  }

  return {
    ...state,
    records,
    favorites: state.favorites.filter((f) => !SAMPLE_STAMP.test(f.createdAt)),
    isSampleData: false,
  }
}

export function createBlankState(currentProfile?: UserProfile, currentSettings?: AppState['settings']): AppState {
  const today = getTodayKey()
  return {
    version: 2,
    profile: currentProfile ?? {
      name: 'ゲスト',
      gender: 'female',
      age: 30,
      heightCm: 162,
      initialWeight: 60.0,
      targetWeight: 55.0,
      startDate: today,
      targetDate: addDays(today, 90),
      activityLevel: 'light',
    },
    settings: currentSettings ?? {
      geminiApiKey: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
    },
    records: {},
    favorites: [],
    isSampleData: false,
  }
}

export function loadState(): AppState {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const validated = validateAndNormalizeState(JSON.parse(raw))
      if (validated.ok) return validated.state
    }
  } catch {
    // fall through: unreadable data is preserved below
  }
  // The app saves right after loading, so keep unreadable data before it is overwritten.
  if (raw) {
    try {
      localStorage.setItem(BROKEN_BACKUP_KEY, raw)
    } catch {
      // storage full or disabled
    }
  }
  return createSampleState()
}

/** Returns false when the data could not be persisted (quota / storage disabled). */
export function saveState(state: AppState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function buildExportPayload(state: AppState, includeApiKey = false): string {
  const exportObj: AppState = {
    ...state,
    settings: {
      ...state.settings,
      geminiApiKey: includeApiKey ? state.settings.geminiApiKey : '',
    },
  }
  return JSON.stringify(exportObj, null, 2)
}

export async function downloadJsonBackup(state: AppState, includeApiKey = false): Promise<string> {
  const filename = `mintbody-backup-${getTodayKey()}.json`
  const json = buildExportPayload(state, includeApiKey)
  if (isNativeApp) {
    const saved = await writeBackupFile(filename, json)
    markBackupDone()
    return `ドキュメント/MintBody/${saved}`
  }
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  markBackupDone()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
  return filename
}

export type ValidateStateResult =
  | { ok: true; state: AppState; recordCount: number; favoriteCount: number }
  | { ok: false; error: string }

function isMealCategory(val: unknown): val is MealCategory {
  return val === 'breakfast' || val === 'lunch' || val === 'dinner' || val === 'snack'
}

function isConditionTag(val: unknown): val is ConditionTag {
  return typeof val === 'string' && (CONDITION_TAGS as readonly string[]).includes(val)
}

export function validateAndNormalizeState(
  raw: unknown,
  fallbackSettings?: AppState['settings'],
): ValidateStateResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'バックアップファイルがJSONオブジェクトではありません。' }
  }
  const obj = raw as Record<string, unknown>
  if (!obj.profile || typeof obj.profile !== 'object') {
    return { ok: false, error: 'profile 情報が見つかりません。' }
  }
  if (!obj.records || typeof obj.records !== 'object') {
    return { ok: false, error: 'records データが見つかりません。' }
  }

  const p = obj.profile as Record<string, unknown>
  const today = getTodayKey()
  const profile: UserProfile = {
    name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'ゲスト',
    gender: p.gender === 'male' || p.gender === 'female' || p.gender === 'other' ? p.gender : 'female',
    age: clampNum(p.age, 10, 120, 30),
    heightCm: clampNum(p.heightCm, 100, 230, 162),
    initialWeight: clampNum(p.initialWeight, 25, 250, 60),
    targetWeight: clampNum(p.targetWeight, 25, 250, 55),
    startDate: isValidDateKey(p.startDate) ? p.startDate : today,
    targetDate: isValidDateKey(p.targetDate) ? p.targetDate : addDays(today, 90),
    activityLevel:
      p.activityLevel === 'sedentary' ||
      p.activityLevel === 'light' ||
      p.activityLevel === 'moderate' ||
      p.activityLevel === 'active'
        ? p.activityLevel
        : 'light',
  }

  const rawRecords = obj.records as Record<string, unknown>
  const records: Record<string, DailyRecord> = {}
  for (const [dateKey, value] of Object.entries(rawRecords)) {
    if (!isValidDateKey(dateKey) || !value || typeof value !== 'object') continue
    const r = value as Record<string, unknown>
    const meals: MealEntry[] = Array.isArray(r.meals)
      ? r.meals
          .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
          .map((m) => ({
            id: typeof m.id === 'string' && m.id ? m.id : createId('m'),
            name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : '食事',
            kcal: Math.round(clampNum(m.kcal, 0, 10000, 0)),
            protein: round1(clampNum(m.protein, 0, 500, 0)),
            fat: round1(clampNum(m.fat, 0, 500, 0)),
            carbs: round1(clampNum(m.carbs, 0, 1000, 0)),
            category: isMealCategory(m.category) ? m.category : 'lunch',
            source:
              m.source === 'ai' || m.source === 'favorite' || m.source === 'copied' ? m.source : 'manual',
            createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
          }))
      : []

    const exercises: ExerciseEntry[] = Array.isArray(r.exercises)
      ? r.exercises
          .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
          .map((e) => ({
            id: typeof e.id === 'string' && e.id ? e.id : createId('ex'),
            name: typeof e.name === 'string' && e.name.trim() ? e.name.trim() : '運動',
            minutes: Math.round(clampNum(e.minutes, 1, 600, 30)),
            kcal: Math.round(clampNum(e.kcal, 0, 5000, 0)),
            createdAt: typeof e.createdAt === 'string' ? e.createdAt : new Date().toISOString(),
          }))
      : []

    const rawScore = Number(r.conditionScore)
    const conditionScore =
      rawScore >= 1 && rawScore <= 5 ? (Math.round(rawScore) as 1 | 2 | 3 | 4 | 5) : undefined

    const conditionTags = Array.isArray(r.conditionTags)
      ? Array.from(new Set(r.conditionTags.filter(isConditionTag)))
      : []

    const weight =
      typeof r.weight === 'number' && Number.isFinite(r.weight) && r.weight >= 20 && r.weight <= 300
        ? round1(r.weight)
        : undefined

    records[dateKey] = {
      date: dateKey,
      weight,
      meals,
      exercises,
      conditionScore,
      conditionTags,
      conditionNote: typeof r.conditionNote === 'string' ? r.conditionNote : undefined,
      ...healthFields(r),
    }
  }

  const favorites: FavoriteMeal[] = Array.isArray(obj.favorites)
    ? obj.favorites
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map((f) => ({
          id: typeof f.id === 'string' && f.id ? f.id : createId('fav'),
          name: typeof f.name === 'string' && f.name.trim() ? f.name.trim() : 'お気に入り',
          kcal: Math.round(clampNum(f.kcal, 0, 10000, 0)),
          protein: round1(clampNum(f.protein, 0, 500, 0)),
          fat: round1(clampNum(f.fat, 0, 500, 0)),
          carbs: round1(clampNum(f.carbs, 0, 1000, 0)),
          category: isMealCategory(f.category) ? f.category : 'lunch',
          createdAt: typeof f.createdAt === 'string' ? f.createdAt : new Date().toISOString(),
        }))
    : []

  const rawSettings = (obj.settings ?? {}) as Record<string, unknown>
  const importedKey = typeof rawSettings.geminiApiKey === 'string' ? rawSettings.geminiApiKey : ''
  const settings = {
    geminiApiKey: importedKey || fallbackSettings?.geminiApiKey || '',
    geminiModel: normalizeGeminiModel(
      typeof rawSettings.geminiModel === 'string' && rawSettings.geminiModel.trim()
        ? rawSettings.geminiModel.trim()
        : fallbackSettings?.geminiModel || DEFAULT_GEMINI_MODEL,
    ),
  }

  return {
    ok: true,
    state: {
      version: 2,
      profile,
      settings,
      records,
      favorites,
      isSampleData: Boolean(obj.isSampleData),
      prefs: normalizePrefs(obj.prefs),
    },
    recordCount: Object.keys(records).length,
    favoriteCount: favorites.length,
  }
}

function healthFields(r: object): Partial<DailyRecord> {
  const out: Partial<DailyRecord> = {}
  for (const key of ['steps', 'sleepMinutes', 'healthExerciseMinutes'] as const) {
    const value = (r as Record<string, unknown>)[key]
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) out[key] = Math.round(value)
  }
  return out
}

function normalizePrefs(raw: unknown): UserPrefs | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const customStaples = Array.isArray(r.customStaples)
    ? r.customStaples
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .filter((c) => isMealCategory(c.category) && typeof c.name === 'string' && c.name.trim() !== '')
        .map((c) => ({
          category: c.category as MealCategory,
          name: (c.name as string).trim(),
          kcal: Math.round(clampNum(c.kcal, 0, 10000, 0)),
          protein: round1(clampNum(c.protein, 0, 500, 0)),
          fat: round1(clampNum(c.fat, 0, 500, 0)),
          carbs: round1(clampNum(c.carbs, 0, 1000, 0)),
        }))
    : []
  return {
    exerciseMenu: typeof r.exerciseMenu === 'string' ? r.exerciseMenu : undefined,
    customStaples,
    hiddenStaples: Array.isArray(r.hiddenStaples)
      ? r.hiddenStaples.filter((h): h is string => typeof h === 'string')
      : [],
  }
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}
