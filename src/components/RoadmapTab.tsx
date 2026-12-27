import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ArrowUpRight, CalendarDays, Tag } from 'lucide-react'
import { CONDITION_LEVELS, CONDITION_TAGS } from '../types'
import type { ConditionTag, DailyRecord, UserProfile } from '../types'
import { formatFullDateJP, formatShortDate } from '../lib/dates'
import { calculateMetabolicSummary, round1 } from '../lib/metabolism'
import { buildConditionHistory, buildRoadmapSeries } from '../lib/roadmap'
import type { RoadmapPoint } from '../lib/roadmap'

interface RoadmapTabProps {
  records: Record<string, DailyRecord>
  profile: UserProfile
  onJumpToDate: (date: string) => void
}

type RangeOption = 30 | 90 | 'all'

export function RoadmapTab({ records, profile, onJumpToDate }: RoadmapTabProps) {
  const [range, setRange] = useState<RangeOption>(30)
  const [tagFilter, setTagFilter] = useState<ConditionTag | 'all'>('all')

  const summary = useMemo(() => calculateMetabolicSummary(records, profile), [records, profile])
  const chartData = useMemo(
    () => buildRoadmapSeries(records, profile, range),
    [records, profile, range],
  )
  const historyRows = useMemo(
    () => buildConditionHistory(records, tagFilter),
    [records, tagFilter],
  )

  const latestAvg7 = useMemo(() => {
    for (let i = chartData.length - 1; i >= 0; i--) {
      if (chartData[i].movingAvg7 !== null) return chartData[i].movingAvg7
    }
    return null
  }, [chartData])

  const latestTheoretical = chartData[chartData.length - 1]?.theoreticalWeight ?? profile.targetWeight
  const diffFromTheory =
    latestAvg7 !== null ? round1(latestAvg7 - latestTheoretical) : round1(summary.effectiveWeight.weight - latestTheoretical)

  // Compute balanced Y domain including raw weights, moving avg, theoretical line, and targetWeight
  const yDomain = useMemo<[number, number]>(() => {
    const vals: number[] = [profile.targetWeight]
    for (const p of chartData) {
      if (p.actualWeight !== null) vals.push(p.actualWeight)
      if (p.movingAvg7 !== null) vals.push(p.movingAvg7)
      vals.push(p.theoreticalWeight)
    }
    const min = Math.min(...vals)
    const max = Math.max(...vals)
    const pad = Math.max(0.8, (max - min) * 0.14)
    return [Math.floor((min - pad) * 10) / 10, Math.ceil((max + pad) * 10) / 10]
  }, [chartData, profile.targetWeight])

  const hasAnyWeight = chartData.some((p) => p.actualWeight !== null)

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Header & KPI Summary */}
      <section className="app-card p-5" aria-label="ロードマップKPI">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500">目標ペースと推移</p>
            <h1 className="mt-0.5 text-lg font-bold tracking-tight text-slate-900">
              ロードマップ
            </h1>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 tabular-nums">
            <CalendarDays className="h-3 w-3" />
            あと {summary.daysRemaining}日
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <KpiTile
            label="最新実測"
            value={`${summary.effectiveWeight.weight.toFixed(1)}`}
            unit="kg"
            sub={
              summary.effectiveWeight.source === 'record' && summary.effectiveWeight.date
                ? formatShortDate(summary.effectiveWeight.date)
                : '初期値'
            }
          />
          <KpiTile
            label="7日平均"
            value={latestAvg7 !== null ? latestAvg7.toFixed(1) : '--'}
            unit="kg"
            highlight
            sub="ブレ補正"
          />
          <KpiTile
            label="理論値との差"
            value={`${diffFromTheory > 0 ? '+' : ''}${diffFromTheory.toFixed(1)}`}
            unit="kg"
            sub={diffFromTheory <= 0 ? '順調ペース' : 'ゆるめペース'}
          />
          <KpiTile
            label="目標まで"
            value={`${Math.max(0, summary.remainingWeightKg).toFixed(1)}`}
            unit="kg"
            sub={`目標 ${profile.targetWeight}kg`}
          />
        </div>
      </section>

      {/* Requirement #6: 7-day Moving Average Chart */}
      <section className="app-card p-4 sm:p-5" aria-label="体重と7日移動平均グラフ">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">体重・7日移動平均・理論目標</h2>
            <p className="text-[11px] text-slate-500">
              日々の水分変動に惑わされず、太い緑線の流れを確認しましょう
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
            {([
              { id: 30, label: '30日' },
              { id: 90, label: '90日' },
              { id: 'all', label: '全期間' },
            ] as const).map((opt) => (
              <button
                key={String(opt.id)}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  range === opt.id
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Clean Legend */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-4 rounded-full bg-emerald-600" />
            7日移動平均（太線）
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-slate-400/75" />
            単日実測（点・細線）
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed border-teal-500" />
            理論目標線
          </span>
        </div>

        <div className="mt-3 h-[260px] w-full">
          {!hasAnyWeight ? (
            <div className="flex h-full items-center justify-center rounded-2xl bg-slate-50 text-xs text-slate-400">
              体重を記録すると7日移動平均グラフが表示されます
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 12, left: -16, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e9f1ec" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e2ebe6' }}
                  minTickGap={22}
                />
                <YAxis
                  domain={yDomain}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => `${v.toFixed(1)}`}
                />
                <Tooltip content={<CustomRoadmapTooltip />} />
                <ReferenceLine
                  y={profile.targetWeight}
                  stroke="#a7f3d0"
                  strokeDasharray="2 4"
                />
                {/* Theoretical goal curve */}
                <Line
                  type="monotone"
                  dataKey="theoreticalWeight"
                  name="理論目標"
                  stroke="#0d9488"
                  strokeWidth={1.6}
                  strokeDasharray="5 5"
                  dot={false}
                  activeDot={{ r: 4, fill: '#0d9488', stroke: '#fff', strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
                {/* Single-day raw weight: thin translucent line + subtle dots */}
                <Line
                  type="monotone"
                  dataKey="actualWeight"
                  name="実測値"
                  stroke="rgba(100,116,139,0.42)"
                  strokeWidth={1.2}
                  connectNulls
                  dot={{ r: 2.8, fill: 'rgba(100,116,139,0.55)', strokeWidth: 0 }}
                  activeDot={{ r: 4.5, fill: '#475569', stroke: '#fff', strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
                {/* 7-day rolling moving average: bold mint-emerald focus line */}
                <Line
                  type="monotone"
                  dataKey="movingAvg7"
                  name="7日移動平均"
                  stroke="#059669"
                  strokeWidth={3}
                  connectNulls
                  dot={false}
                  activeDot={{ r: 5.5, fill: '#059669', stroke: '#ffffff', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f4faf6] px-3 py-2 text-[11px] text-slate-600 tabular-nums">
          <span>
            目標日：<strong className="font-semibold text-slate-800">{formatFullDateJP(profile.targetDate)}</strong>
          </span>
          <span>
            最新体重ベース基礎代謝：<strong className="font-semibold text-emerald-700">{summary.bmr.toLocaleString()} kcal</strong>
          </span>
        </div>
      </section>

      {/* Requirement #9: Condition Context Tag History & Filter */}
      <section className="app-card p-4 sm:p-5 space-y-3" aria-label="体調コンテキスト振り返り">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Tag className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">体調コンテキストの振り返り</h2>
          </div>
          <span className="text-[11px] text-slate-400 tabular-nums">{historyRows.length}件</span>
        </div>

        <div className="flex flex-wrap gap-1.5 pb-1">
          <button
            type="button"
            onClick={() => setTagFilter('all')}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition ${
              tagFilter === 'all'
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
            }`}
          >
            すべて
          </button>
          {CONDITION_TAGS.map((tag) => {
            const active = tagFilter === tag
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(tag)}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                }`}
              >
                {tag}
              </button>
            )
          })}
        </div>

        {historyRows.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-3 py-5 text-center text-xs text-slate-400">
            該当する体調タグの記録はまだありません。
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {historyRows.slice(0, 12).map((row) => {
              const scoreLabel = CONDITION_LEVELS.find((l) => l.score === row.conditionScore)?.label
              return (
                <li key={row.date} className="py-3 first:pt-1 last:pb-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatShortDate(row.date)}
                        </span>
                        {row.weight !== undefined && (
                          <span className="font-medium text-slate-700 tabular-nums">
                            {row.weight.toFixed(1)}kg
                            {row.weightDelta !== undefined && (
                              <span
                                className={`ml-1 text-[11px] font-semibold ${
                                  row.weightDelta < 0
                                    ? 'text-emerald-600'
                                    : row.weightDelta > 0
                                      ? 'text-amber-600'
                                      : 'text-slate-400'
                                }`}
                              >
                                ({row.weightDelta > 0 ? '+' : ''}
                                {row.weightDelta.toFixed(1)})
                              </span>
                            )}
                          </span>
                        )}
                        {scoreLabel && (
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            体調：{scoreLabel}
                          </span>
                        )}
                      </div>

                      {row.conditionTags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {row.conditionTags.map((t) => (
                            <span
                              key={t}
                              className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-100"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}

                      {row.conditionNote && (
                        <p className="text-[11px] text-slate-500">{row.conditionNote}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onJumpToDate(row.date)}
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-50"
                    >
                      開く
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

function KpiTile({
  label,
  value,
  unit,
  sub,
  highlight,
}: {
  label: string
  value: string
  unit: string
  sub?: string
  highlight?: boolean
}) {
  return (
    <div
      className={`rounded-2xl border p-3 ${
        highlight
          ? 'border-emerald-200 bg-emerald-50/70'
          : 'border-[#e8efeb] bg-[#f8fbf9]'
      }`}
    >
      <div className="text-[10px] font-medium text-slate-500">{label}</div>
      <div className="mt-1 flex items-baseline gap-0.5 tabular-nums">
        <span className={`text-lg font-bold tracking-tight ${highlight ? 'text-emerald-800' : 'text-slate-900'}`}>
          {value}
        </span>
        <span className="text-[11px] font-medium text-slate-400">{unit}</span>
      </div>
      {sub && <div className="mt-0.5 text-[10px] text-slate-400 tabular-nums">{sub}</div>}
    </div>
  )
}

function CustomRoadmapTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: Array<{ payload: RoadmapPoint }>
}) {
  if (!active || !payload || payload.length === 0) return null
  const p = payload[0].payload

  return (
    <div className="min-w-[170px] rounded-xl border border-[#dce8e1] bg-white/95 p-3 text-xs shadow-lg backdrop-blur-xs">
      <div className="font-bold text-slate-900 tabular-nums">{formatShortDate(p.date)}</div>
      <div className="mt-1.5 space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-emerald-700">7日平均</span>
          <span className="font-bold text-emerald-800">
            {p.movingAvg7 !== null ? `${p.movingAvg7.toFixed(1)} kg` : '--'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">単日実測</span>
          <span className="font-semibold text-slate-700">
            {p.actualWeight !== null ? `${p.actualWeight.toFixed(1)} kg` : '未記録'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-teal-600">理論目標</span>
          <span className="font-medium text-teal-700">{p.theoreticalWeight.toFixed(1)} kg</span>
        </div>
      </div>

      {p.conditionTags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2">
          {p.conditionTags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
