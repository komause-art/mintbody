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

export interface SafeJsonParseResult {
  ok: true
  data: ParsedMealSuggestion
}

export interface SafeJsonParseFailure {
  ok: false
  error: string
  rawSnippet: string
}

/**
 * Strip Markdown code blocks (```json ... ```) and stray surrounding text,
 * then safely parse JSON into a normalized meal suggestion.
 */
export function parseGeminiMealJson(rawText: string): SafeJsonParseResult | SafeJsonParseFailure {
  const snippet = (rawText ?? '').trim().slice(0, 220)
  if (!rawText || !rawText.trim()) {
    return {
      ok: false,
      error: 'AIからの応答が空でした。手動入力でそのまま登録できます。',
      rawSnippet: '(空のレスポンス)',
    }
  }

  // Step 1: Remove ```json ... ``` or ``` ... ``` markdown code fences
  const fencedStripped = rawText
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim()

  const candidates: string[] = [fencedStripped]

  // Step 2: Fallback extraction of first JSON object {...} in text
  const objectMatch = fencedStripped.match(/\{[\s\S]*\}/)
  if (objectMatch && objectMatch[0] !== fencedStripped) {
    candidates.push(objectMatch[0])
  }

  // Step 3: Fallback if model returned an array [{...}]
  const arrayMatch = fencedStripped.match(/\[[\s\S]*\]/)
  if (arrayMatch) {
    candidates.push(arrayMatch[0])
  }

  let parsed: unknown
  let lastError: unknown

  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(candidate)
      break
    } catch (err) {
      lastError = err
    }
  }

  if (parsed === undefined) {
    return {
      ok: false,
      error: `AI応答のJSON解析に失敗しました（${lastError instanceof Error ? lastError.message : '形式エラー'}）。下の生テキストを参考に手動入力できます。`,
      rawSnippet: snippet,
    }
  }

  const obj = Array.isArray(parsed) ? parsed[0] : parsed
  if (!obj || typeof obj !== 'object') {
    return {
      ok: false,
      error: 'AI応答が想定したJSONオブジェクト形式ではありませんでした。手動入力で登録できます。',
      rawSnippet: snippet,
    }
  }

  const record = obj as Record<string, unknown>
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : ''
  const kcal = toSafeNumber(record.kcal ?? record.calories)
  const protein = toSafeNumber(record.protein ?? record.p)
  const fat = toSafeNumber(record.fat ?? record.f)
  const carbs = toSafeNumber(record.carbs ?? record.carbohydrates ?? record.c)

  if (!name || kcal <= 0) {
    return {
      ok: false,
      error: 'AI応答から料理名またはカロリーを正しく読み取れませんでした。手動入力で調整してください。',
      rawSnippet: snippet,
    }
  }

  const category = normalizeCategory(record.category)
  const note = typeof record.note === 'string' ? record.note.trim() : undefined

  return {
    ok: true,
    data: {
      name,
      kcal: Math.round(kcal),
      protein: round1(protein),
      fat: round1(fat),
      carbs: round1(carbs),
      category,
      note,
    },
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
  suggestion: ParsedMealSuggestion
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
    'あなたは日本の管理栄養士です。入力された食事テキストや写真から、おおよその栄養価を推定してください。',
    '必ず次のJSONオブジェクト形式のみを出力し、説明文やMarkdown装飾は付けないでください。',
    '{"name":"料理名（簡潔に）","kcal":整数,"protein":数値,"fat":数値,"carbs":数値,"note":"推定のポイントを1文"}',
    params.description.trim() ? `補足メモ: ${params.description.trim()}` : '写真に写っている食事を解析してください。',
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

    const parsed = parseGeminiMealJson(rawText)
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.error,
        rawSnippet: parsed.rawSnippet,
      }
    }

    return { ok: true, suggestion: parsed.data }
  } catch (err) {
    return {
      ok: false,
      error: `通信エラー: ${err instanceof Error ? err.message : 'ネットワークを確認してください。'}（手動入力はそのまま利用できます）`,
    }
  }
}
