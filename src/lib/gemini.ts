import type { Ingredient, MealCategory, ParsedMealSuggestion } from '../types'

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
export const GEMINI_MODEL_OPTIONS: readonly { id: string; label: string }[] = [
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite（推奨・高速/低コスト）' },
  { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash（高精度）' },
  { id: 'gemini-4-argon', label: 'gemini-4-argon（上位推論）' },
] as const

const DEPRECATED_MODEL_MAP: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
}

export function normalizeGeminiModel(model?: string): string {
  const trimmed = (model ?? '').trim()
  if (!trimmed) return DEFAULT_GEMINI_MODEL
  return DEPRECATED_MODEL_MAP[trimmed] ?? trimmed
}

export const MAX_IMAGE_SIDE_PX = 800
export const JPEG_QUALITY = 0.78

export interface ResizedImageResult {
  base64: string
  dataUrl: string
  mimeType: 'image/jpeg'
  width: number
  height: number
  sizeKb: number
  originalSizeKb: number
}

/**
 * Resize an uploaded image strictly to max long-edge 800px and encode as JPEG.
 */
export async function resizeImageToJpeg(
  file: File,
  maxSide = MAX_IMAGE_SIDE_PX,
  quality = JPEG_QUALITY,
): Promise<ResizedImageResult> {
  const originalSizeKb = Math.max(1, Math.round(file.size / 1024))

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('画像の読み込みに失敗しました。別の画像でお試しください。'))
    }
    image.src = objectUrl
  })

  const { naturalWidth: srcW, naturalHeight: srcH } = img
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH, 1))
  const width = Math.max(1, Math.round(srcW * scale))
  const height = Math.max(1, Math.round(srcH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('画像リサイズ用のCanvasを初期化できませんでした。')
  }

  // White background prevents transparent PNGs from turning black in JPEG
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0, width, height)

  const dataUrl = canvas.toDataURL('image/jpeg', quality)
  const base64 = dataUrl.split(',')[1] ?? ''
  const sizeKb = Math.max(1, Math.round((base64.length * 3) / 4 / 1024))

  return {
    base64,
    dataUrl,
    mimeType: 'image/jpeg',
    width,
    height,
    sizeKb,
    originalSizeKb,
  }
}

export type ParseMealsResult =
  | { ok: true; meals: ParsedMealSuggestion[]; skipped: string[] }
  | { ok: false; error: string; rawSnippet: string }

/**
 * Parse the AI reply ({"meals":[...]}, a bare array, or one object) into meal items.
 * Items that cannot be read are reported in `skipped` instead of being dropped silently.
 */
export function parseGeminiMealsJson(rawText: string): ParseMealsResult {
  const snippet = (rawText ?? '').trim().slice(0, 220)
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: 'AIからの応答が空でした。手動入力でそのまま登録できます。', rawSnippet: '(空のレスポンス)' }
  }

  const stripped = rawText.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim()
  // Try the whole text first, then the widest {...} and [...] inside surrounding prose.
  const candidates = [stripped, stripped.match(/\{[\s\S]*\}/)?.[0], stripped.match(/\[[\s\S]*\]/)?.[0]]

  let parsed: unknown
  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      parsed = JSON.parse(candidate)
      break
    } catch {
      // try the next candidate
    }
  }
  if (parsed === undefined) {
    return { ok: false, error: 'AI応答の解析に失敗しました。もう一度お試しください。', rawSnippet: snippet }
  }

  const wrapped = (parsed as { meals?: unknown } | null)?.meals
  const items: unknown[] = Array.isArray(wrapped) ? wrapped : Array.isArray(parsed) ? parsed : [parsed]

  const meals: ParsedMealSuggestion[] = []
  const skipped: string[] = []
  for (const item of items) {
    const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    const rawKcal = record.kcal ?? record.calories
    const hasKcal = /\d/.test(String(rawKcal ?? ''))
    const ingredients = parseIngredients(record.ingredients)
    if (!name || (!hasKcal && !ingredients)) {
      skipped.push(name || '（名称不明）')
      continue
    }
    meals.push({
      name,
      kcal: Math.round(toSafeNumber(rawKcal)),
      protein: round1(toSafeNumber(record.protein ?? record.p)),
      fat: round1(toSafeNumber(record.fat ?? record.f)),
      carbs: round1(toSafeNumber(record.carbs ?? record.carbohydrates ?? record.c)),
      category: normalizeCategory(record.category),
      // 内訳があれば、AIが出した合計ではなく内訳から計算した値を使う
      ...(ingredients ? { ingredients, ...sumIngredients(ingredients) } : {}),
    })
  }

  if (meals.length === 0) {
    return { ok: false, error: 'AI応答から食事を読み取れませんでした。言い方を変えてお試しください。', rawSnippet: snippet }
  }
  return { ok: true, meals, skipped }
}

/** 1つでも読めない・あり得ない値があれば内訳全体を使わない（欠けた合計は過少になるため） */
function parseIngredients(value: unknown): Ingredient[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined
  const list: Ingredient[] = []
  for (const item of value) {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const name = typeof r.name === 'string' ? r.name.trim() : ''
    const required = [r.grams, r.kcal100, r.protein100, r.fat100, r.carbs100]
    if (!name || required.some((v) => !/\d/.test(String(v ?? '')))) return undefined
    const [grams, kcal100, protein100, fat100, carbs100] = required.map(toSafeNumber)
    // 100gあたりは脂質そのもの（約900kcal）が上限。PFCの合計は100gを超えない
    if (!(grams > 0) || kcal100 > 902 || protein100 + fat100 + carbs100 > 101) return undefined
    list.push({ name, grams, kcal100, protein100, fat100, carbs100 })
  }
  return list
}

export function sumIngredients(list: readonly Ingredient[]) {
  const total = (pick: (i: Ingredient) => number) => list.reduce((s, i) => s + (pick(i) * i.grams) / 100, 0)
  return {
    kcal: Math.round(total((i) => i.kcal100)),
    protein: round1(total((i) => i.protein100)),
    fat: round1(total((i) => i.fat100)),
    carbs: round1(total((i) => i.carbs100)),
  }
}

function toSafeNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value)
  if (typeof value === 'string') {
    // Take the first number only, so "400-500" or "約400（目安500）" is not concatenated.
    const num = Number.parseFloat(value.replace(/,/g, '').match(/\d+(\.\d+)?/)?.[0] ?? '')
    return Number.isFinite(num) ? Math.max(0, num) : 0
  }
  return 0
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function normalizeCategory(value: unknown): MealCategory | undefined {
  if (value === 'breakfast' || value === 'lunch' || value === 'dinner' || value === 'snack') {
    return value
  }
  if (value === '朝食') return 'breakfast'
  if (value === '昼食') return 'lunch'
  if (value === '夕食') return 'dinner'
  if (value === '間食') return 'snack'
  return undefined
}

export interface ConnectionTestResult {
  ok: boolean
  message: string
  latencyMs?: number
  model: string
}

export async function testGeminiConnection(
  apiKey: string,
  model = DEFAULT_GEMINI_MODEL,
): Promise<ConnectionTestResult> {
  const trimmedKey = apiKey.trim()
  const targetModel = normalizeGeminiModel(model)

  if (!trimmedKey) {
    return { ok: false, message: 'APIキーを入力してください。', model: targetModel }
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    targetModel,
  )}:generateContent`

  const startedAt = performance.now()
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': trimmedKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'OKとだけ返答してください。' }] }],
        generationConfig: { maxOutputTokens: 64, temperature: 0 },
      }),
    })
    const latencyMs = Math.round(performance.now() - startedAt)

    if (!res.ok) {
      let detail = `HTTP ${res.status}`
      try {
        const body = await res.json()
        const msg = body?.error?.message
        if (typeof msg === 'string' && msg) detail = msg
      } catch {
        // ignore body parse failure
      }
      return {
        ok: false,
        message: `接続に失敗しました: ${detail}`,
        latencyMs,
        model: targetModel,
      }
    }

    return {
      ok: true,
      message: `接続OK（${targetModel} / ${latencyMs}ms）`,
      latencyMs,
      model: targetModel,
    }
  } catch (err) {
    return {
      ok: false,
      message: `通信エラー: ${err instanceof Error ? err.message : 'ネットワークを確認してください。'}`,
      model: targetModel,
    }
  }
}

export interface AnalyzeMealResponse {
  ok: true
  meals: ParsedMealSuggestion[]
  skipped: string[]
  /** 混雑などで別のモデルに切り替えたときだけ入る */
  fallbackModel?: string
}

export interface AnalyzeMealError {
  ok: false
  error: string
  rawSnippet?: string
}

/** 混雑や一時的な不調。同じ内容を送り直せば通ることがある */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504])
/** 自動の切り替え先。料金の高い上位モデルには勝手に切り替えない */
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash']
const RETRY_DELAY_MS = 2000

/** 選んだモデルで2回、だめなら別のモデルで1回ずつ試す */
async function generateWithRetry(model: string, apiKey: string, body: string, delayMs: number) {
  const attempts = [model, model, ...FALLBACK_MODELS.filter((m) => m !== model)]
  let failure: { res: Response } | { err: unknown } = { err: undefined }
  for (const [i, target] of attempts.entries()) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, delayMs))
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(target)}:generateContent`,
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body },
      )
      if (res.ok) return { res, usedModel: target }
      // 切り替え先が使えない場合も、最初に起きたエラーを残して次へ進む
      if (target === model) {
        if (!RETRYABLE_STATUS.has(res.status)) return { res, usedModel: target }
        failure = { res }
      }
    } catch (err) {
      if (target === model) failure = { err }
    }
  }
  if ('res' in failure) return { res: failure.res, usedModel: model }
  throw failure.err
}

export async function analyzeMealWithGemini(params: {
  retryDelayMs?: number
  apiKey: string
  model?: string
  description: string
  image?: ResizedImageResult | null
}): Promise<AnalyzeMealResponse | AnalyzeMealError> {
  const apiKey = params.apiKey.trim()
  const model = normalizeGeminiModel(params.model)

  if (!apiKey) {
    return {
      ok: false,
      error: 'Gemini APIキーが未設定です。右上の「設定」からAPIキーを保存してください。',
    }
  }

  if (!params.description.trim() && !params.image) {
    return {
      ok: false,
      error: '食事の内容を入力するか、写真を選択してください。',
    }
  }

  const prompt = [
    'あなたは日本の管理栄養士です。入力された食事の文章や写真から、おおよその栄養価を推定してください。',
    '文章は音声の文字起こしのことがあり、朝・昼・夕・間食がまとめて話されます。明らかな誤変換は文脈から補ってください。',
    '食べたり飲んだりしたものは一つも省略せず、品目ごとに分けて、量の指定があれば反映してください。同じ品目でも食事の区分が違えば別々にします。',
    'categoryは breakfast / lunch / dinner / snack のいずれかです。文中の言葉（朝、昼、夜、おやつ等）で判断し、手がかりがない場合はcategoryを省いてください。',
    '必ず次のJSON形式のみを出力してください。',
    '各品目は食材に分解し、ingredientsに入れてください。調理に使う油、ドレッシング、ソース、砂糖などの調味料、飲んだ汁も食材として数えます。',
    'gramsは食べた分の重さ（g）です。量の指定がなければ日本の一般的な1人前とし、写真では器や箸の大きさを手がかりにしてください。',
    'kcal100・protein100・fat100・carbs100は、日本食品標準成分表（八訂）を基準にした可食部100gあたりの値です。gramsと同じ状態（炊いた後、ゆでた後、焼いた後など）の値を使ってください。',
    '市販品や外食チェーンの商品で1食分の表示値が分かる場合も、重さと100gあたりの値に直して、合計がその表示値に合うようにしてください。',
    '{"meals":[{"name":"料理名と量","category":"breakfast","kcal":整数,"protein":数値,"fat":数値,"carbs":数値,"ingredients":[{"name":"食材名","grams":数値,"kcal100":数値,"protein100":数値,"fat100":数値,"carbs100":数値}]}]}',
    params.description.trim() ? `食事の内容: ${params.description.trim()}` : '写真に写っている食事を解析してください。',
  ].join('\n')

  const parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }> = [
    { text: prompt },
  ]
  if (params.image) {
    parts.push({
      inline_data: {
        mime_type: params.image.mimeType,
        data: params.image.base64,
      },
    })
  }

  try {
    const { res, usedModel } = await generateWithRetry(
      model,
      apiKey,
      JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
      }),
      params.retryDelayMs ?? RETRY_DELAY_MS,
    )

    if (!res.ok) {
      let detail = `HTTP ${res.status}`
      try {
        const errJson = await res.json()
        if (typeof errJson?.error?.message === 'string') {
          detail = errJson.error.message
        }
      } catch {
        // ignore
      }
      return {
        ok: false,
        error: `Gemini APIエラー: ${detail}（手動入力はそのまま利用できます）`,
      }
    }

    const data = await res.json()
    const rawText: string =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? '')
        .join('\n') ?? ''

    if (data?.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
      return { ok: false, error: '内容が長く、解析が途中で切れました。朝・昼・夜に分けてお試しください。' }
    }

    const parsed = parseGeminiMealsJson(rawText)
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.error,
        rawSnippet: parsed.rawSnippet,
      }
    }

    return {
      ok: true,
      meals: parsed.meals,
      skipped: parsed.skipped,
      ...(usedModel !== model ? { fallbackModel: usedModel } : {}),
    }
  } catch (err) {
    return {
      ok: false,
      error: `通信エラー: ${err instanceof Error ? err.message : 'ネットワークを確認してください。'}（手動入力はそのまま利用できます）`,
    }
  }
}
