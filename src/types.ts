export type TabId = 'home' | 'roadmap'

export type Gender = 'female' | 'male' | 'other'

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active'

export type MealCategory = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export type ConditionTag =
  | '睡眠不足'
  | '外食・飲み会'
  | 'ストレス'
  | '快腸'
  | '運動あり'
  | 'むくみ'

export const CONDITION_TAGS: readonly ConditionTag[] = [
  '睡眠不足',
  '外食・飲み会',
  'ストレス',
  '快腸',
  '運動あり',
  'むくみ',
] as const

export const MEAL_CATEGORIES: readonly { id: MealCategory; label: string }[] = [
  { id: 'breakfast', label: '朝ごはん' },
  { id: 'lunch', label: '昼ごはん' },
  { id: 'dinner', label: '夕ごはん' },
  { id: 'snack', label: 'おやつ' },
] as const

export const ACTIVITY_LEVELS: readonly {
  id: ActivityLevel
  label: string
  description: string
  factor: number
}[] = [
  { id: 'sedentary', label: 'ほぼ座り仕事', description: '通勤・デスクワーク中心', factor: 1.2 },
  { id: 'light', label: '軽い活動', description: '週1〜3回の軽い運動・徒歩通勤', factor: 1.375 },
  { id: 'moderate', label: '適度な活動', description: '週3〜5回の運動・立ち仕事', factor: 1.55 },
  { id: 'active', label: '活発', description: '毎日運動・肉体労働', factor: 1.725 },
] as const

export const CONDITION_LEVELS: readonly {
  score: 1 | 2 | 3 | 4 | 5
  label: string
  short: string
}[] = [
  { score: 1, label: 'しんどい', short: '低' },
  { score: 2, label: 'やや疲れ', short: '疲' },
  { score: 3, label: 'ふつう', short: '普' },
  { score: 4, label: '良い', short: '良' },
  { score: 5, label: '絶好調', short: '快' },
] as const

export interface MealEntry {
  id: string
  name: string
  kcal: number
  protein: number
  fat: number
  carbs: number
  category: MealCategory
  source: 'manual' | 'ai' | 'favorite' | 'copied'
  createdAt: string
}

export interface FavoriteMeal {
  id: string
  name: string
  kcal: number
  protein: number
  fat: number
  carbs: number
  category: MealCategory
  createdAt: string
}

export interface ExerciseEntry {
  id: string
  name: string
  minutes: number
  kcal: number
  createdAt: string
}

export interface DailyRecord {
  date: string // YYYY-MM-DD
  weight?: number
  meals: MealEntry[]
  exercises: ExerciseEntry[]
  conditionScore?: 1 | 2 | 3 | 4 | 5
  conditionTags: ConditionTag[]
  conditionNote?: string
  /** ここから3つはAndroidアプリがヘルスコネクトから取り込む */
  steps?: number
  sleepMinutes?: number
  healthExerciseMinutes?: number
}

export interface UserProfile {
  name: string
  gender: Gender
  age: number
  heightCm: number
  initialWeight: number
  targetWeight: number
  startDate: string // YYYY-MM-DD
  targetDate: string // YYYY-MM-DD
  activityLevel: ActivityLevel
}

export interface AppSettings {
  geminiApiKey: string
  geminiModel: string
}

export interface CustomStaple {
  category: MealCategory
  name: string
  kcal: number
  protein: number
  fat: number
  carbs: number
}

/** 表示の好み。JSONバックアップに含める。 */
export interface UserPrefs {
  exerciseMenu?: string
  customStaples: CustomStaple[]
  /** 非表示にした定番（"category:name"） */
  hiddenStaples: string[]
}

export interface AppState {
  version: 2
  profile: UserProfile
  settings: AppSettings
  records: Record<string, DailyRecord>
  favorites: FavoriteMeal[]
  isSampleData?: boolean
  prefs?: UserPrefs
}

/** 食材1つ分の推定量と、可食部100gあたりの栄養価 */
export interface Ingredient {
  name: string
  grams: number
  kcal100: number
  protein100: number
  fat100: number
  carbs100: number
}

export interface ParsedMealSuggestion {
  /** あれば kcal と PFC はここから計算した値 */
  ingredients?: Ingredient[]
  name: string
  kcal: number
  protein: number
  fat: number
  carbs: number
  category?: MealCategory
  note?: string
}
