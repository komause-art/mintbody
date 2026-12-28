import type { MealCategory, ParsedMealSuggestion } from '../types'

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
    if (!name || !hasKcal) {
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
    })
  }

  if (meals.length === 0) {
    return { ok: false, error: 'AI応答から食事を読み取れませんでした。言い方を変えてお試しください。', rawSnippet: snippet }
  }
  return { ok: true, meals, skipped }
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
}

export interface AnalyzeMealError {
  ok: false
  error: string
  rawSnippet?: string
}

export async function analyzeMealWithGemini(params: {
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
    '{"meals":[{"name":"料理名と量","category":"breakfast","kcal":整数,"protein":数値,"fat":数値,"carbs":数値}]}',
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

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent`

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    })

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

    return { ok: true, meals: parsed.meals, skipped: parsed.skipped }
  } catch (err) {
    return {
      ok: false,
      error: `通信エラー: ${err instanceof Error ? err.message : 'ネットワークを確認してください。'}（手動入力はそのまま利用できます）`,
    }
  }
}
