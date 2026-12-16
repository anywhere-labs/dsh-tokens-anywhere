/**
 * The Anywhere account's usage board: spend, requests and tokens from Tokens Anywhere, per Beijing day as it bills.
 * The host fetches up to 365 Beijing days in one unified read so switching between Today / 7d / 30d / 90d, inspecting
 * Today's live summary, switching chart metrics (Spend / Tokens / Requests), and exploring the full-year calendar
 * heatmap all stay instant and consistent with the model filter.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  Button, IconCloseOutlineRegular, IconRefreshOutlineRegular, SegmentedTabs, Tag, type SegmentedTab,
} from '@deepseek-ai/dsh-client-ui-primitives'
import {
  ANYWHERE_ACCOUNT_ROUTES, buildUsageHeatmapGrid, formatMoneyUnits, isActiveUsageDay, moneyUnits,
  sliceAnywhereUsageRows, summarizeAnywhereActivity, summarizeAnywhereUsage, totalUsageTokens,
  trimLeadingEmptyUsageRows,
  type AnywhereModelView, type AnywhereMoneyDisplay, type AnywhereProblem, type AnywhereUsage,
  type AnywhereUsageDay, type AnywhereUsageMetric, type AnywhereUsageRows, type AnywhereUsageTotals,
  type HeatmapCell, type HeatmapLevel,
} from '../account.ts'
import { Select } from './controls.tsx'
import {
  callHost, formatCount, formatMoney, intlLocale, moneyFormat, problemText, usageCountTicks, usageTicks,
  type Copy, type MoneyFormat,
} from './shared.ts'

/** Viewable date ranges offered in the top filter bar. */
export type AnywhereUsageViewRange = 1 | 7 | 30 | 'all'

/** The model filter's value for every model; `''` is taken by rows without a model. */
const ALL_MODELS = 'all'
/** Models drawn in their own color, as the console's report draws them; the rest share Other. */
const MAX_SERIES = 5
/** Other's key, which no model id takes. */
const OTHER = '\u0000other'
/** Backing query window: one full year for the heatmap, sliced client-side for Today / 7d / 30d / 90d. */
const HEATMAP_QUERY_DAYS = 365
const PLOT_HEIGHT = 132
/** Room above the tallest column for its value. */
const PLOT_TOP = 18
const AXIS_BAND = 22
const AXIS_GAP = 8
const MAX_BAR_WIDTH = 24
const BAR_GAP = 2
const BAR_RADIUS = 4
/** Surface left between the segments of a stack. */
const SEGMENT_GAP = 2
/** What an x-axis date takes, so labels skip days rather than touch. */
const DATE_LABEL_WIDTH = 40
/** Age after which returning to the Usage tab or foregrounding the window triggers a silent refresh. */
const USAGE_STALE_MS = 15_000

const HEAT_WEEKDAY_WIDTH = 26
const HEAT_TOP_BAND = 18
const HEAT_GAP = 3
const HEAT_MIN_CELL = 9
const HEAT_MAX_CELL = 13
const HEAT_LEVELS: readonly HeatmapLevel[] = [0, 1, 2, 3, 4]

/** One color of the chart: a model, or Other. */
interface Series {
  readonly key: string
  readonly label: string
  readonly color: string
}

function formatMetricValue(value: number, metric: AnywhereUsageMetric, format: MoneyFormat, language: string): string {
  switch (metric) {
    case 'amount': return formatMoney(formatMoneyUnits(value), format)
    case 'tokens': return formatCount(value, language)
    case 'requests': return formatCount(value, language)
  }
}

/** An axis value in the compact form the chart has room for. */
function axisTickLabel(value: number, metric: AnywhereUsageMetric, format: MoneyFormat, language: string): string {
  if (metric === 'amount') return `${format.currency === 'CNY' ? '¥' : '$'}${Number(value.toPrecision(3))}`
  return formatCount(value, language)
}

/** A column with a rounded data end, square at its foot. */
function columnPath(x: number, width: number, top: number, foot: number): string {
  const radius = Math.min(BAR_RADIUS, width / 2, foot - top)
  return `M${x},${foot}V${top + radius}Q${x},${top} ${x + radius},${top}H${x + width - radius}Q${x + width},${top} ${x + width},${top + radius}V${foot}Z`
}

function modelMetricOf(day: AnywhereUsageDay, modelKey: string, metric: AnywhereUsageMetric): number {
  switch (metric) {
    case 'amount': return moneyUnits(day.byModel[modelKey] ?? '0')
    case 'tokens': return day.byModelTokens[modelKey] ?? 0
    case 'requests': return day.byModelRequests[modelKey] ?? 0
  }
}

function modelMapOf(day: AnywhereUsageDay, metric: AnywhereUsageMetric): [string, number][] {
  switch (metric) {
    case 'amount': return Object.entries(day.byModel).map(([model, amount]) => [model, moneyUnits(amount)])
    case 'tokens': return Object.entries(day.byModelTokens)
    case 'requests': return Object.entries(day.byModelRequests)
  }
}

/** A day's stack from the baseline up: the colored models in their order, then Other; parts without activity left out. */
function stackOf(day: AnywhereUsageDay, series: readonly Series[], other: Series, metric: AnywhereUsageMetric): { series: Series; value: number }[] {
  const colored = series.map(item => ({ series: item, value: modelMetricOf(day, item.key, metric) }))
  const rest = modelMapOf(day, metric)
    .reduce((sum, [model, value]) => series.some(item => item.key === model) ? sum : sum + value, 0)
  return [...colored, { series: other, value: rest }].filter(part => part.value > 0)
}

function formatBeijingDate(date: string, language: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(`${date}T00:00:00+08:00`).toLocaleDateString(intlLocale(language), { timeZone: 'Asia/Shanghai', ...options })
}

function formatDailyRate(value: number, language: string): string {
  if (value === 0) return '0'
  if (value < 10) return new Intl.NumberFormat(intlLocale(language), { maximumFractionDigits: 1 }).format(value)
  return formatCount(Math.round(value), language)
}

function formatSharePercent(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return '0%'
  const pct = (part / whole) * 100
  if (pct < 0.1) return '<0.1%'
  if (pct >= 10) return `${Math.round(pct)}%`
  return `${pct.toFixed(1)}%`
}

function deltaPercent(current: number, previous: number): { label: string; direction: 'up' | 'down' | 'flat' } | undefined {
  if (previous <= 0) return undefined
  const ratio = ((current - previous) / previous) * 100
  if (Math.abs(ratio) < 0.5) return { label: '0%', direction: 'flat' }
  const rounded = Math.abs(ratio) >= 100 ? Math.round(ratio) : Math.round(ratio)
  return {
    label: `${rounded > 0 ? '+' : ''}${rounded}%`,
    direction: rounded > 0 ? 'up' : 'down',
  }
}

function DailyChart({ daily, series, other, metric, t, language, format }: {
  daily: AnywhereUsage['daily']
  series: readonly Series[]
  other: Series
  metric: AnywhereUsageMetric
  t: Copy
  language: string
  format: MoneyFormat
}) {
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number>()
  const [focusable, setFocusable] = useState(Math.max(0, daily.length - 1))
  const marks = useRef<(SVGRectElement | null)[]>([])

  useEffect(() => {
    setFocusable(Math.max(0, daily.length - 1))
    setActive(undefined)
  }, [daily.length])

  useEffect(() => {
    const element = frame.current
    if (element === null) return
    const observer = new ResizeObserver(() => { setWidth(element.clientWidth) })
    observer.observe(element)
    setWidth(element.clientWidth)
    return () => { observer.disconnect() }
  }, [])

  // Heights and the axis follow the chosen metric (and currency for spend).
  const values = daily.map((day) => {
    if (metric === 'amount') return Number(day.amount) * (format.rate ?? 1)
    if (metric === 'tokens') return totalUsageTokens(day)
    return day.requests
  })
  const max = Math.max(0, ...values)
  const ticks = metric === 'amount' ? usageTicks(max) : usageCountTicks(max)
  const top = ticks[ticks.length - 1] ?? 0
  const axisWidth = Math.max(...ticks.map(tick => axisTickLabel(tick, metric, format, language).length)) * 7 + AXIS_GAP
  const plotWidth = Math.max(0, width - axisWidth)
  const slot = daily.length === 0 ? 0 : plotWidth / daily.length
  const barWidth = Math.max(2, Math.min(MAX_BAR_WIDTH, slot - BAR_GAP))
  const baseline = PLOT_TOP + PLOT_HEIGHT
  const y = (value: number): number => baseline - (top === 0 ? 0 : value / top) * PLOT_HEIGHT
  const center = (index: number): number => axisWidth + slot * (index + 0.5)
  const every = Math.max(1, Math.ceil(DATE_LABEL_WIDTH / (slot || 1)))
  const peak = values.indexOf(max)
  const date = (value: string): string => `${Number(value.slice(5, 7))}/${Number(value.slice(8, 10))}`
  const peakText = (day: AnywhereUsageDay): string => {
    if (metric === 'amount') return formatMoney(day.amount, format)
    if (metric === 'tokens') return formatCount(totalUsageTokens(day), language)
    return formatCount(day.requests, language)
  }
  const spoken = (index: number): string => {
    const day = daily[index]!
    const parts = stackOf(day, series, other, metric)
      .map(part => `${part.series.label} ${formatMetricValue(part.value, metric, format, language)}`)
      .join(t('，', ', '))
    return t(
      `${date(day.date)}，花费 ${formatMoney(day.amount, format)}，${formatCount(day.requests, language)} 次请求，${formatCount(totalUsageTokens(day), language)} Tokens${parts === '' ? '' : `（${parts}）`}`,
      `${date(day.date)}: ${formatMoney(day.amount, format)}, ${formatCount(day.requests, language)} requests, ${formatCount(totalUsageTokens(day), language)} tokens${parts === '' ? '' : ` (${parts})`}`,
    )
  }

  const keys = (event: KeyboardEvent<SVGRectElement>, index: number): void => {
    const next = event.key === 'ArrowLeft' ? index - 1 : event.key === 'ArrowRight' ? index + 1
      : event.key === 'Home' ? 0 : event.key === 'End' ? daily.length - 1 : undefined
    if (next === undefined || next < 0 || next >= daily.length) return
    event.preventDefault()
    setFocusable(next)
    marks.current[next]?.focus()
  }

  const shown = active === undefined ? undefined : daily[active]
  const tipBefore = active !== undefined && center(active) > axisWidth + plotWidth / 2
  const chartLabel = metric === 'amount'
    ? t('每日花费', 'Daily spend')
    : metric === 'tokens'
      ? t('每日 Tokens', 'Daily tokens')
      : t('每日请求', 'Daily requests')

  return (
    <div className="dshAnywhereChart" ref={frame} style={{ height: PLOT_TOP + PLOT_HEIGHT + AXIS_BAND }}>
      {width > 0 && (
        <svg width={width} height={PLOT_TOP + PLOT_HEIGHT + AXIS_BAND} role="group" aria-label={chartLabel}>
          {ticks.map(tick => (
            <g key={tick}>
              <line className="dshAnywhereGrid" x1={axisWidth} x2={width} y1={y(tick) + 0.5} y2={y(tick) + 0.5} />
              <text className="dshAnywhereTick" x={axisWidth - AXIS_GAP} y={y(tick) + 4} textAnchor="end">{axisTickLabel(tick, metric, format, language)}</text>
            </g>
          ))}
          {daily.map((day, index) => {
            const value = values[index]!
            const parts = stackOf(day, series, other, metric)
            const total = parts.reduce((sum, part) => sum + part.value, 0)
            // A day with any use stays visible, however small beside the tallest.
            const stackTop = value > 0 ? Math.min(y(value), baseline - 2) : baseline
            const scale = total === 0 ? 0 : (baseline - stackTop) / total
            const x = center(index) - barWidth / 2
            let below = 0
            return (
              <g key={day.date}>
                {total > 0 && (
                  <g className="dshAnywhereStack" data-active={active === index ? '' : undefined}>
                    {parts.map((part, order) => {
                      // Every part above the first gives up its foot to the surface gap; one too thin for it is left to the tooltip.
                      const foot = baseline - below * scale - (order === 0 ? 0 : SEGMENT_GAP)
                      below += part.value
                      const head = baseline - below * scale
                      if (foot - head < 1) return null
                      return order === parts.length - 1
                        ? <path key={part.series.key} className="dshAnywhereBar" style={{ fill: part.series.color }} d={columnPath(x, barWidth, head, foot)} />
                        : <rect key={part.series.key} className="dshAnywhereBar" style={{ fill: part.series.color }} x={x} y={head} width={barWidth} height={foot - head} />
                    })}
                  </g>
                )}
                {(daily.length - 1 - index) % every === 0 && (
                  <text className="dshAnywhereTick" x={center(index)} y={baseline + 16} textAnchor="middle">{date(day.date)}</text>
                )}
                <rect ref={(element) => { marks.current[index] = element }} className="dshAnywhereHit"
                  x={axisWidth + slot * index} y={0} width={slot} height={baseline} fill="transparent"
                  role="img" aria-label={spoken(index)} tabIndex={index === focusable ? 0 : -1}
                  onPointerEnter={() => { setActive(index) }} onPointerLeave={() => { setActive(undefined) }}
                  onFocus={() => { setActive(index); setFocusable(index) }} onBlur={() => { setActive(undefined) }}
                  onKeyDown={(event) => { keys(event, index) }} />
              </g>
            )
          })}
          {max > 0 && active === undefined && daily[peak] !== undefined && (
            <text className="dshAnywherePeak" x={center(peak)} y={y(max) - 6}
              textAnchor={center(peak) < 40 ? 'start' : center(peak) > width - 40 ? 'end' : 'middle'}>{peakText(daily[peak]!)}</text>
          )}
        </svg>
      )}
      {shown !== undefined && active !== undefined && (
        <div className="dshAnywhereTooltip" data-before={tipBefore ? '' : undefined} role="presentation"
          style={{ left: center(active) + (tipBefore ? -1 : 1) * (barWidth / 2 + 8), top: PLOT_TOP }}>
          <strong>
            {metric === 'amount'
              ? formatMoney(shown.amount, format)
              : metric === 'tokens'
                ? `${formatCount(totalUsageTokens(shown), language)} Tokens`
                : `${formatCount(shown.requests, language)} ${t('次请求', 'requests')}`}
          </strong>
          {stackOf(shown, series, other, metric).map(part => (
            <span key={part.series.key} className="dshAnywhereTooltipRow">
              <span className="dshAnywhereSwatch" style={{ background: part.series.color }} />
              <span className="dshAnywhereTooltipName">{part.series.label}</span>
              <span className="dshAnywhereTooltipValue">{formatMetricValue(part.value, metric, format, language)}</span>
            </span>
          ))}
          <span className="dshAnywhereTooltipMeta">
            {metric !== 'amount' && `${formatMoney(shown.amount, format)} · `}
            {metric !== 'requests' && `${formatCount(shown.requests, language)} ${t('次请求', 'req')}`}
            {metric !== 'requests' && metric !== 'tokens' && ' · '}
            {metric !== 'tokens' && `${formatCount(totalUsageTokens(shown), language)} Tokens`}
          </span>
          <span className="dshAnywhereTooltipDate">{shown.date}</span>
        </div>
      )}
    </div>
  )
}

/** Stacked horizontal share bar for the single-day "Today" view, keeping the same model palette as the daily chart. */
function TodayModelDistribution({ day, series, other, metric, t, language, format }: {
  day: AnywhereUsageDay
  series: readonly Series[]
  other: Series
  metric: AnywhereUsageMetric
  t: Copy
  language: string
  format: MoneyFormat
}) {
  const parts = stackOf(day, series, other, metric)
  const total = parts.reduce((sum, part) => sum + part.value, 0)
  const [hovered, setHovered] = useState<string>()
  if (total <= 0) {
    return <p className="dshAnywhereEmpty">{t('当前指标暂无非零记录。', 'No non-zero values for this metric.')}</p>
  }
  return (
    <div className="dshAnywhereTodayDist">
      <div className="dshAnywhereTodayBar" role="img" aria-label={t('今日模型分布', 'Today by model')}>
        {parts.map((part) => {
          const pct = (part.value / total) * 100
          return (
            <div
              key={part.series.key}
              className="dshAnywhereTodayBarSeg"
              data-dimmed={hovered !== undefined && hovered !== part.series.key ? '' : undefined}
              style={{ flexGrow: part.value, background: part.series.color }}
              title={`${part.series.label}: ${formatMetricValue(part.value, metric, format, language)} (${formatSharePercent(part.value, total)})`}
              onPointerEnter={() => { setHovered(part.series.key) }}
              onPointerLeave={() => { setHovered(undefined) }}
            >
              {pct >= 12 && <span className="dshAnywhereTodayBarPct">{formatSharePercent(part.value, total)}</span>}
            </div>
          )
        })}
      </div>
      <ul className="dshAnywhereLegend">
        {parts.map(part => (
          <li
            key={part.series.key}
            data-dimmed={hovered !== undefined && hovered !== part.series.key ? '' : undefined}
            onPointerEnter={() => { setHovered(part.series.key) }}
            onPointerLeave={() => { setHovered(undefined) }}
          >
            <span className="dshAnywhereSwatch" style={{ background: part.series.color }} aria-hidden="true" />
            <span className="dshAnywhereLegendName" title={part.series.key === OTHER ? undefined : part.series.key}>{part.series.label}</span>
            <span className="dshAnywhereLegendValue">
              {formatMetricValue(part.value, metric, format, language)} ({formatSharePercent(part.value, total)})
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The chart's colors named, with what each used in the range, beneath the chart as in the console. */
function Legend({ items, metric, format, language }: {
  items: readonly (Series & { value: number })[]
  metric: AnywhereUsageMetric
  format: MoneyFormat
  language: string
}) {
  return (
    <ul className="dshAnywhereLegend">
      {items.map(item => (
        <li key={item.key}>
          <span className="dshAnywhereSwatch" style={{ background: item.color }} aria-hidden="true" />
          <span className="dshAnywhereLegendName" title={item.key === OTHER ? undefined : item.key}>{item.label}</span>
          <span className="dshAnywhereLegendValue">{formatMetricValue(item.value, metric, format, language)}</span>
        </li>
      ))}
    </ul>
  )
}

/** The chart's values without hovering. */
function DailyTable({ daily, todayDate, t, language, format }: {
  daily: AnywhereUsage['daily']
  todayDate: string | undefined
  t: Copy
  language: string
  format: MoneyFormat
}) {
  return (
    <div className="dshAnywhereTableFrame">
      <table className="dshAnywhereTable">
        <thead>
          <tr>
            <th scope="col">{t('日期', 'Date')}</th>
            <th scope="col">{t('花费', 'Spend')}</th>
            <th scope="col">{t('请求', 'Requests')}</th>
            <th scope="col">Tokens</th>
          </tr>
        </thead>
        <tbody>
          {[...daily].reverse().map(day => (
            <tr key={day.date}>
              <th scope="row">
                <span className="dshAnywhereDateCell">
                  <span>{day.date}</span>
                  {day.date === todayDate && <Tag className="dshAnywhereStatusTag" tone="info">{t('今日', 'Today')}</Tag>}
                </span>
              </th>
              <td>{formatMoney(day.amount, format)}</td>
              <td>{formatCount(day.requests, language)}</td>
              <td>{formatCount(totalUsageTokens(day), language)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Full-year Beijing calendar heatmap in DSH's blue intensity ramp with hover breakdown and click-to-pin inspection. */
function UsageHeatmap({ daily, series, other, metric, t, language, format }: {
  daily: readonly AnywhereUsageDay[]
  series: readonly Series[]
  other: Series
  metric: AnywhereUsageMetric
  t: Copy
  language: string
  format: MoneyFormat
}) {
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hovered, setHovered] = useState<{ cell: HeatmapCell; x: number; y: number; before: boolean }>()
  const [selectedDate, setSelectedDate] = useState<string>()
  const cellRefs = useRef<Map<string, SVGRectElement>>(new Map())

  useEffect(() => {
    const element = frame.current
    if (element === null) return
    const observer = new ResizeObserver(() => { setWidth(element.clientWidth) })
    observer.observe(element)
    setWidth(element.clientWidth)
    return () => { observer.disconnect() }
  }, [])

  const grid = useMemo(() => buildUsageHeatmapGrid(daily, metric), [daily, metric])
  const stats = useMemo(() => summarizeAnywhereActivity(daily), [daily])
  const selectedCell = useMemo(
    () => selectedDate === undefined ? undefined : grid.cells.find(cell => cell.day.date === selectedDate),
    [grid.cells, selectedDate],
  )

  const colCount = Math.max(1, grid.columns.length)
  const avail = Math.max(0, width - HEAT_WEEKDAY_WIDTH)
  const idealCell = colCount > 0 ? Math.floor((avail - HEAT_GAP * (colCount - 1)) / colCount) : HEAT_MAX_CELL
  const cellSize = Math.max(HEAT_MIN_CELL, Math.min(HEAT_MAX_CELL, idealCell))
  const step = cellSize + HEAT_GAP
  const svgWidth = HEAT_WEEKDAY_WIDTH + colCount * step - HEAT_GAP
  const svgHeight = HEAT_TOP_BAND + 7 * step - HEAT_GAP

  const cellX = (column: number): number => HEAT_WEEKDAY_WIDTH + column * step
  const cellY = (weekday: number): number => HEAT_TOP_BAND + weekday * step

  const showCellTooltip = (cell: HeatmapCell, target: SVGRectElement): void => {
    const container = frame.current
    if (container === null) return
    const frameRect = container.getBoundingClientRect()
    const cellRect = target.getBoundingClientRect()
    const relCenter = cellRect.left - frameRect.left + cellRect.width / 2
    const before = relCenter > frameRect.width / 2
    const x = before ? cellRect.left - frameRect.left - 8 : cellRect.right - frameRect.left + 8
    const y = Math.max(0, cellRect.top - frameRect.top - 8)
    setHovered({ cell, x, y, before })
  }

  const weekdays = language.startsWith('zh')
    ? [{ row: 0, label: '一' }, { row: 2, label: '三' }, { row: 4, label: '五' }]
    : [{ row: 0, label: 'Mon' }, { row: 2, label: 'Wed' }, { row: 4, label: 'Fri' }]

  const monthName = (year: number, month: number): string => {
    if (language.startsWith('zh')) return `${month}月`
    return new Date(Date.UTC(year, month - 1, 15)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
  }

  const moveFocus = (event: KeyboardEvent<SVGRectElement>, cell: HeatmapCell): void => {
    let target: HeatmapCell | undefined
    if (event.key === 'ArrowLeft') target = grid.columns[cell.column - 1]?.[cell.weekday]
    else if (event.key === 'ArrowRight') target = grid.columns[cell.column + 1]?.[cell.weekday]
    else if (event.key === 'ArrowUp') target = grid.columns[cell.column]?.[cell.weekday - 1]
    else if (event.key === 'ArrowDown') target = grid.columns[cell.column]?.[cell.weekday + 1]
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setSelectedDate(current => current === cell.day.date ? undefined : cell.day.date)
      return
    }
    if (target === undefined) return
    event.preventDefault()
    cellRefs.current.get(target.day.date)?.focus()
  }

  const metricName = metric === 'amount'
    ? t('按花费着色', 'Colored by spend')
    : metric === 'tokens'
      ? t('按 Tokens 着色', 'Colored by tokens')
      : t('按请求着色', 'Colored by requests')

  const hoveredCell = hovered?.cell
  const hoveredParts = hoveredCell === undefined ? [] : stackOf(hoveredCell.day, series, other, metric).slice(0, 3)
  const selectedParts = selectedCell === undefined ? [] : stackOf(selectedCell.day, series, other, metric).slice(0, 3)

  return (
    <figure className="dshAnywhereUsageCard">
      <figcaption className="dshAnywherePanelTitle dshAnywhereHeatmapHead">
        <span className="dshAnywhereTitleGroup">
          <span>{t('用量热力图', 'Usage heatmap')}</span>
          <Tag className="dshAnywhereStatusTag" tone="neutral">{t('近 1 年', 'Last year')}</Tag>
        </span>
        <span className="dshAnywhereHeatmapSummary">
          <span>{t(`活跃 ${stats.activeDays} 天`, `${stats.activeDays} active days`)}</span>
          <span className="dshAnywhereDot" aria-hidden="true">·</span>
          <span>{t(`最长连续 ${stats.longestStreak} 天`, `Best streak ${stats.longestStreak}d`)}</span>
          {stats.currentStreak > 0 && (
            <>
              <span className="dshAnywhereDot" aria-hidden="true">·</span>
              <span>{t(`当前连续 ${stats.currentStreak} 天`, `Current ${stats.currentStreak}d`)}</span>
            </>
          )}
        </span>
      </figcaption>
      <div className="dshAnywhereHeatmapFrame" ref={frame}>
        <div className="dshAnywhereHeatmapScroll">
          <div className="dshAnywhereHeatmapCanvas" style={{ width: svgWidth, height: svgHeight }}>
            <svg width={svgWidth} height={svgHeight} role="grid" aria-label={t('近一年每日用量热力图', 'Daily usage heatmap over the last year')}>
              {grid.monthLabels.map(label => (
                <text key={`${label.year}-${label.month}-${label.column}`} className="dshAnywhereTick" x={cellX(label.column)} y={11}>
                  {monthName(label.year, label.month)}
                </text>
              ))}
              {weekdays.map(item => (
                <text key={item.row} className="dshAnywhereTick" x={0} y={cellY(item.row) + cellSize - 2}>
                  {item.label}
                </text>
              ))}
              {grid.cells.map((cell) => {
                const isSelected = selectedDate === cell.day.date
                const isHovered = hoveredCell?.day.date === cell.day.date
                const ariaLabel = t(
                  `${cell.day.date}${cell.isToday ? '（今日）' : ''}：花费 ${formatMoney(cell.day.amount, format)}，${formatCount(cell.day.requests, language)} 次请求，${formatCount(totalUsageTokens(cell.day), language)} Tokens`,
                  `${cell.day.date}${cell.isToday ? ' (Today)' : ''}: ${formatMoney(cell.day.amount, format)}, ${formatCount(cell.day.requests, language)} requests, ${formatCount(totalUsageTokens(cell.day), language)} tokens`,
                )
                return (
                  <rect
                    key={cell.day.date}
                    ref={(node) => {
                      if (node === null) cellRefs.current.delete(cell.day.date)
                      else cellRefs.current.set(cell.day.date, node)
                    }}
                    className="dshAnywhereHeatCell"
                    data-level={cell.level}
                    data-today={cell.isToday ? '' : undefined}
                    data-selected={isSelected ? '' : undefined}
                    data-active={isHovered ? '' : undefined}
                    x={cellX(cell.column)}
                    y={cellY(cell.weekday)}
                    width={cellSize}
                    height={cellSize}
                    rx={Math.min(3, cellSize * 0.24)}
                    ry={Math.min(3, cellSize * 0.24)}
                    role="gridcell"
                    aria-label={ariaLabel}
                    aria-selected={isSelected}
                    tabIndex={cell.isToday ? 0 : -1}
                    onPointerEnter={(event) => { showCellTooltip(cell, event.currentTarget) }}
                    onPointerLeave={() => { setHovered(current => current?.cell.day.date === cell.day.date ? undefined : current) }}
                    onFocus={(event) => { showCellTooltip(cell, event.currentTarget) }}
                    onBlur={() => { setHovered(current => current?.cell.day.date === cell.day.date ? undefined : current) }}
                    onClick={() => { setSelectedDate(current => current === cell.day.date ? undefined : cell.day.date) }}
                    onKeyDown={(event) => { moveFocus(event, cell) }}
                  />
                )
              })}
            </svg>
          </div>
        </div>
        {hovered !== undefined && hoveredCell !== undefined && (
          <div
            className="dshAnywhereTooltip"
            data-before={hovered.before ? '' : undefined}
            role="presentation"
            style={{ left: hovered.x, top: hovered.y }}
          >
            <span className="dshAnywhereTooltipDate">
              {hoveredCell.day.date} · {formatBeijingDate(hoveredCell.day.date, language, { weekday: 'short' })}
              {hoveredCell.isToday ? t(' · 今日', ' · Today') : ''}
            </span>
            {isActiveUsageDay(hoveredCell.day) ? (
              <>
                <strong>
                  {metric === 'amount'
                    ? formatMoney(hoveredCell.day.amount, format)
                    : metric === 'tokens'
                      ? `${formatCount(totalUsageTokens(hoveredCell.day), language)} Tokens`
                      : `${formatCount(hoveredCell.day.requests, language)} ${t('次请求', 'requests')}`}
                </strong>
                <span className="dshAnywhereTooltipMeta">
                  {metric !== 'amount' && `${formatMoney(hoveredCell.day.amount, format)} · `}
                  {metric !== 'requests' && `${formatCount(hoveredCell.day.requests, language)} ${t('次请求', 'req')}`}
                  {metric !== 'requests' && metric !== 'tokens' && ' · '}
                  {metric !== 'tokens' && `${formatCount(totalUsageTokens(hoveredCell.day), language)} Tokens`}
                </span>
                {hoveredParts.map(part => (
                  <span key={part.series.key} className="dshAnywhereTooltipRow">
                    <span className="dshAnywhereSwatch" style={{ background: part.series.color }} />
                    <span className="dshAnywhereTooltipName">{part.series.label}</span>
                    <span className="dshAnywhereTooltipValue">{formatMetricValue(part.value, metric, format, language)}</span>
                  </span>
                ))}
              </>
            ) : (
              <span>{t('当日无用量', 'No usage on this day')}</span>
            )}
          </div>
        )}
      </div>
      <div className="dshAnywhereHeatmapFoot">
        {selectedCell !== undefined ? (
          <div className="dshAnywhereHeatmapPinned">
            <span className="dshAnywhereHeatmapPinnedDate">
              {selectedCell.day.date}
              {selectedCell.isToday ? t('（今日）', ' (Today)') : ''}
            </span>
            {isActiveUsageDay(selectedCell.day) ? (
              <span className="dshAnywhereHeatmapPinnedStats">
                <strong>{formatMoney(selectedCell.day.amount, format)}</strong>
                <span>{formatCount(selectedCell.day.requests, language)} {t('次请求', 'req')}</span>
                <span>{formatCount(totalUsageTokens(selectedCell.day), language)} Tokens</span>
                {selectedParts.length > 0 && (
                  <span className="dshAnywhereHeatmapPinnedModels">
                    {selectedParts.map(part => part.series.label).join(' · ')}
                  </span>
                )}
              </span>
            ) : (
              <span className="dshAnywhereSecondary">{t('当日无用量', 'No usage on this day')}</span>
            )}
            <button
              type="button"
              className="dshAnywherePinnedClear"
              aria-label={t('取消选中日期', 'Clear selected date')}
              onClick={() => { setSelectedDate(undefined) }}
            >
              <IconCloseOutlineRegular size={12} />
            </button>
          </div>
        ) : (
          <span className="dshAnywhereSecondary dshAnywhereHeatmapHint">
            {metricName}{t(' · 点击日期可固定查看当日明细', ' · Click a day to pin its details')}
          </span>
        )}
        <div className="dshAnywhereHeatLegend" aria-hidden="true">
          <span>{t('少', 'Less')}</span>
          {HEAT_LEVELS.map(level => (
            <span key={level} className="dshAnywhereHeatSwatch" data-level={level} />
          ))}
          <span>{t('多', 'More')}</span>
        </div>
      </div>
    </figure>
  )
}

function Stat({ label, badge, value, detail }: { label: string; badge?: ReactNode; value: ReactNode; detail?: ReactNode }) {
  return (
    <div className="dshAnywhereStat">
      <div className="dshAnywhereStatHead">
        <span className="dshAnywhereSecondary">{label}</span>
        {badge}
      </div>
      <span className="dshAnywhereStatValue">{value}</span>
      {detail !== undefined && <span className="dshAnywhereSecondary dshAnywhereStatDetail">{detail}</span>}
    </div>
  )
}

function modelDisplayName(id: string, models: readonly AnywhereModelView[] | undefined, t: Copy): string {
  return id === '' ? t('未知模型', 'Unknown model') : models?.find(item => item.id === id)?.name ?? id
}

export interface AnywhereUsageState {
  readonly boardId: string
  readonly days: AnywhereUsageViewRange
  readonly setDays: (days: AnywhereUsageViewRange) => void
  readonly model: string
  readonly setModel: (model: string) => void
  readonly loading: boolean
  readonly problem: AnywhereProblem | undefined
  readonly usage: AnywhereUsage | undefined
  readonly history: AnywhereUsage | undefined
  readonly used: readonly string[]
  readonly choices: readonly string[]
  readonly refresh: () => void
}

/** Read and filter usage rows so the top tabs row and the usage panel share one state. */
export function useAnywhereUsage({ enabled = true, active = true, foregroundTick = 0 }: {
  /** Whether the session can read usage; false skips fetching while keeping the hook order stable. */
  enabled?: boolean
  /** Whether the Usage tab is currently visible; returning after `USAGE_STALE_MS` triggers a silent refresh. */
  active?: boolean
  /** Incremented whenever the window returns to the foreground. */
  foregroundTick?: number
}): AnywhereUsageState {
  const boardId = useId()
  const [days, setDays] = useState<AnywhereUsageViewRange>(30)
  const [model, setModel] = useState(ALL_MODELS)
  const [read, setRead] = useState<AnywhereUsageRows>()
  const [loading, setLoading] = useState(enabled)
  const [problem, setProblem] = useState<AnywhereProblem>()
  const [attempt, setAttempt] = useState(0)
  const lastLoadedAt = useRef(0)
  const inFlight = useRef(false)

  useEffect(() => {
    if (!enabled) {
      inFlight.current = false
      setLoading(false)
      return
    }
    let current = true
    inFlight.current = true
    setLoading(true)
    const query = new URLSearchParams({ days: String(HEATMAP_QUERY_DAYS) })
    callHost<AnywhereUsageRows>(`${ANYWHERE_ACCOUNT_ROUTES.usage}?${query.toString()}`).then((reply) => {
      if (!current) return
      if (reply.error !== undefined) setProblem(reply.error)
      else if (reply.result !== undefined) {
        setRead(reply.result)
        setProblem(undefined)
        lastLoadedAt.current = Date.now()
      }
    }, () => {
      if (current) setProblem({ code: 'failed' })
    }).finally(() => {
      if (current) {
        inFlight.current = false
        setLoading(false)
      }
    })
    return () => { current = false }
  }, [enabled, attempt])

  useEffect(() => {
    if (!enabled || !active || inFlight.current || lastLoadedAt.current === 0) return
    if (Date.now() - lastLoadedAt.current >= USAGE_STALE_MS) setAttempt(value => value + 1)
  }, [enabled, active, foregroundTick])

  const historyAll = useMemo(() => read === undefined ? undefined : summarizeAnywhereUsage(read), [read])
  const history = useMemo(
    () => read === undefined || model === ALL_MODELS ? historyAll : summarizeAnywhereUsage(read, model),
    [historyAll, model, read],
  )
  const windowRows = useMemo(() => {
    if (read === undefined) return undefined
    return days === 'all' ? trimLeadingEmptyUsageRows(read) : sliceAnywhereUsageRows(read, days)
  }, [read, days])
  const windowAll = useMemo(() => windowRows === undefined ? undefined : summarizeAnywhereUsage(windowRows), [windowRows])
  const usage = useMemo(
    () => windowRows === undefined || model === ALL_MODELS ? windowAll : summarizeAnywhereUsage(windowRows, model),
    [windowAll, model, windowRows],
  )
  // Order model colors from the full history so each model keeps a stable color across Today / 7d / 30d / 90d and the heatmap.
  const used = useMemo(() => historyAll?.models.map(row => row.model) ?? [], [historyAll])
  // A chosen model stays on offer in a range without its use, so the filter keeps saying what the numbers show.
  const choices = useMemo(() => model === ALL_MODELS || used.includes(model) ? used : [...used, model], [model, used])
  const refresh = useCallback((): void => { setAttempt(value => value + 1) }, [])

  return { boardId, days, setDays, model, setModel, loading, problem, usage, history, used, choices, refresh }
}

/** Date range, model filter, and refresh button, aligned on the right of the section tabs row. */
export function AnywhereUsageFilters({ state, t, models }: {
  state: AnywhereUsageState
  t: Copy
  /** Named in the model filter where the catalog knows them. */
  models: readonly AnywhereModelView[] | undefined
}) {
  const rangeItems: [SegmentedTab<'1' | '7' | '30' | 'all'>, ...SegmentedTab<'1' | '7' | '30' | 'all'>[]] = [
    { value: '1', label: t('今天', 'Today'), id: `${state.boardId}-range-1`, panelId: `${state.boardId}-board` },
    { value: '7', label: t('7天', '7d'), id: `${state.boardId}-range-7`, panelId: `${state.boardId}-board` },
    { value: '30', label: t('30天', '30d'), id: `${state.boardId}-range-30`, panelId: `${state.boardId}-board` },
    { value: 'all', label: t('全部', 'All'), id: `${state.boardId}-range-all`, panelId: `${state.boardId}-board` },
  ]
  return (
    <div className="dshAnywhereFilters">
      {/* The range takes the page's own section tabs, so both groups read as one control family. */}
      <SegmentedTabs
        className="dshAnywhereRangeTabs"
        label={t('时间范围', 'Date range')}
        value={String(state.days) as '1' | '7' | '30' | 'all'}
        items={rangeItems}
        onChange={(next) => {
          const parsed: AnywhereUsageViewRange = next === '1' ? 1 : next === '7' ? 7 : next === 'all' ? 'all' : 30
          state.setDays(parsed)
        }}
      />
      <Select
        value={state.model}
        disabled={state.choices.length === 0}
        ariaLabel={t('按模型筛选', 'Filter by model')}
        options={[
          { value: ALL_MODELS, label: t('全部模型', 'All models') },
          ...state.choices.map(choice => ({ value: choice, label: modelDisplayName(choice, models, t) })),
        ]}
        onChange={state.setModel}
      />
      <button
        type="button"
        className="dshAnywhereFilterButton"
        disabled={state.loading}
        data-spinning={state.loading ? '' : undefined}
        aria-label={state.loading ? t('正在刷新用量…', 'Refreshing usage…') : t('刷新用量', 'Refresh usage')}
        onClick={state.refresh}
      >
        <IconRefreshOutlineRegular size={16} />
        <span>{t('刷新', 'Refresh')}</span>
      </button>
    </div>
  )
}

export function AnywhereUsageBoard({ state, t, language, models, money: display }: {
  state: AnywhereUsageState
  t: Copy
  language: string
  /** Named in the per-model table where the catalog knows them. */
  models: readonly AnywhereModelView[] | undefined
  /** How the account shows money; dollars until the Host knows the site's currency. */
  money: AnywhereMoneyDisplay | undefined
}) {
  const money = moneyFormat(display, language)
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const [metric, setMetric] = useState<AnywhereUsageMetric>('amount')
  const { boardId, days, model, loading, problem, usage, history, used, refresh } = state
  const name = (id: string): string => modelDisplayName(id, models, t)

  // Colors are given on every model's usage in the range, so a filter never repaints the models that stay.
  const colored: Series[] = used.slice(0, MAX_SERIES).map((key, index) => ({ key, label: name(key), color: `var(--dsh-anywhere-series-${index + 1})` }))
  const other: Series = { key: OTHER, label: t('其他', 'Other'), color: 'var(--dsh-anywhere-series-other)' }
  // A model of Other shown alone keeps Other's color, under its own name.
  const series = model === ALL_MODELS || colored.some(item => item.key === model) ? colored : [...colored, { key: model, label: name(model), color: other.color }]
  const colorOf = (modelId: string): string => series.find(item => item.key === modelId)?.color ?? other.color

  const modelMetric = (row: AnywhereUsage['models'][number]): number => {
    if (metric === 'amount') return moneyUnits(row.amount)
    if (metric === 'tokens') return totalUsageTokens(row)
    return row.requests
  }
  const rest = usage?.models.filter(row => !series.some(item => item.key === row.model)).reduce((sum, row) => sum + modelMetric(row), 0) ?? 0
  const legend = [
    ...series.flatMap((item) => {
      const row = usage?.models.find(entry => entry.model === item.key)
      const val = row === undefined ? 0 : modelMetric(row)
      return val > 0 ? [{ ...item, value: val }] : []
    }),
    ...(rest > 0 ? [{ ...other, value: rest }] : []),
  ]

  const totals = usage?.totals
  const activity = useMemo(() => usage === undefined ? undefined : summarizeAnywhereActivity(usage.daily), [usage])
  const today = history?.daily[history.daily.length - 1]
  const yesterday = history !== undefined && history.daily.length >= 2 ? history.daily[history.daily.length - 2] : undefined
  const totalTokens = totals === undefined ? 0 : totalUsageTokens(totals)
  const totalSpendUnits = totals === undefined ? 0 : moneyUnits(totals.amount)
  const cacheBase = totals === undefined ? 0 : totals.inputTokens + totals.cacheTokens
  const cacheHitPct = totals !== undefined && totals.cacheTokens > 0 && cacheBase > 0
    ? Math.round((totals.cacheTokens / cacheBase) * 100)
    : undefined

  const todaySpendDelta = days === 1 && today !== undefined && yesterday !== undefined
    ? deltaPercent(moneyUnits(today.amount), moneyUnits(yesterday.amount))
    : undefined
  const todayReqDelta = days === 1 && today !== undefined && yesterday !== undefined
    ? deltaPercent(today.requests, yesterday.requests)
    : undefined

  const metricTabs: [SegmentedTab<AnywhereUsageMetric>, ...SegmentedTab<AnywhereUsageMetric>[]] = [
    { value: 'amount', label: t('花费', 'Spend'), id: `${boardId}-metric-amount`, panelId: `${boardId}-trend` },
    { value: 'tokens', label: 'Tokens', id: `${boardId}-metric-tokens`, panelId: `${boardId}-trend` },
    { value: 'requests', label: t('请求', 'Requests'), id: `${boardId}-metric-requests`, panelId: `${boardId}-trend` },
  ]

  const trendTitle = days === 1
    ? t('今日模型分布', 'Today by model')
    : metric === 'amount'
      ? t('每日花费', 'Daily spend')
      : metric === 'tokens'
        ? t('每日 Tokens', 'Daily tokens')
        : t('每日请求', 'Daily requests')

  const spendDetail = (() => {
    if (activity === undefined) return undefined
    if (days === 1) {
      if (yesterday === undefined) return t('按北京时间今日累计', 'Beijing day total')
      return t(`昨日 ${formatMoney(yesterday.amount, money)}`, `Yesterday ${formatMoney(yesterday.amount, money)}`)
    }
    if (activity.activeDays > 0 && activity.activeDays < activity.totalDays) {
      return t(
        `日均 ${formatMoney(activity.dailyAverageAmount, money)} · 活跃日均 ${formatMoney(activity.activeAverageAmount, money)}`,
        `Avg ${formatMoney(activity.dailyAverageAmount, money)}/d · Active ${formatMoney(activity.activeAverageAmount, money)}/d`,
      )
    }
    return t(
      `日均 ${formatMoney(activity.dailyAverageAmount, money)} · 峰值 ${formatMoney(activity.peakAmount, money)}`,
      `Avg ${formatMoney(activity.dailyAverageAmount, money)}/d · Peak ${formatMoney(activity.peakAmount, money)}`,
    )
  })()

  const requestDetail = (() => {
    if (activity === undefined || totals === undefined) return undefined
    if (days === 1) {
      const avgTokens = totals.requests > 0 ? Math.round(totalTokens / totals.requests) : 0
      const parts: string[] = []
      if (yesterday !== undefined) parts.push(t(`昨日 ${formatCount(yesterday.requests, language)} 次`, `Yesterday ${formatCount(yesterday.requests, language)}`))
      if (avgTokens > 0) parts.push(t(`均 ${formatCount(avgTokens, language)} Tokens/次`, `${formatCount(avgTokens, language)} tok/req`))
      return parts.length > 0 ? parts.join(' · ') : t('按北京时间今日累计', 'Beijing day total')
    }
    return t(
      `日均 ${formatDailyRate(activity.dailyAverageRequests, language)} 次 · 活跃 ${activity.activeDays}/${activity.totalDays} 天`,
      `Avg ${formatDailyRate(activity.dailyAverageRequests, language)}/d · ${activity.activeDays}/${activity.totalDays} active days`,
    )
  })()

  return (
    <div className="dshAnywherePanel">
      {problem !== undefined && (
        <div className="dshAnywhereInlineProblem" role="alert">
          <span>{problemText(problem, t)}</span>
          <Button variant="ghost" size="sm" onClick={refresh}>{t('重试', 'Try again')}</Button>
        </div>
      )}
      {usage === undefined && problem === undefined && <p className="dshAnywhereSecondary" role="status">{t('正在读取用量…', 'Reading usage…')}</p>}
      {usage !== undefined && totals !== undefined && (
        <div className="dshAnywhereBoard" id={`${boardId}-board`} data-loading={loading ? '' : undefined} aria-busy={loading}>
          <div className="dshAnywhereStats">
            <Stat
              label={days === 1 ? t('今日花费', 'Spend today') : t('花费', 'Spend')}
              badge={todaySpendDelta !== undefined
                ? <Tag className="dshAnywhereStatusTag" tone="neutral">{t(`较昨日 ${todaySpendDelta.label}`, `${todaySpendDelta.label} vs yday`)}</Tag>
                : undefined}
              value={formatMoney(totals.amount, money)}
              detail={spendDetail}
            />
            <Stat
              label={days === 1 ? t('今日请求', 'Requests today') : t('请求', 'Requests')}
              badge={todayReqDelta !== undefined
                ? <Tag className="dshAnywhereStatusTag" tone="neutral">{t(`较昨日 ${todayReqDelta.label}`, `${todayReqDelta.label} vs yday`)}</Tag>
                : undefined}
              value={formatCount(totals.requests, language)}
              detail={requestDetail}
            />
            <Stat
              label={days === 1 ? t('今日 Tokens', 'Tokens today') : 'Tokens'}
              badge={cacheHitPct !== undefined
                ? <Tag className="dshAnywhereStatusTag" tone="success">{t(`缓存 ${cacheHitPct}%`, `Cache ${cacheHitPct}%`)}</Tag>
                : undefined}
              value={formatCount(totalTokens, language)}
              detail={t(
                `输入 ${formatCount(totals.inputTokens, language)} · 输出 ${formatCount(totals.outputTokens, language)} · 缓存 ${formatCount(totals.cacheTokens, language)}`,
                `In ${formatCount(totals.inputTokens, language)} · Out ${formatCount(totals.outputTokens, language)} · Cache ${formatCount(totals.cacheTokens, language)}`,
              )}
            />
          </div>

          <figure className="dshAnywhereUsageCard" id={`${boardId}-trend`}>
            <figcaption className="dshAnywherePanelTitle">
              <span>{trendTitle}</span>
              <span className="dshAnywhereCardControls">
                <SegmentedTabs
                  className="dshAnywhereMetricTabs"
                  size="sm"
                  label={t('统计指标', 'Metric')}
                  value={metric}
                  items={metricTabs}
                  onChange={setMetric}
                />
                {totals.requests > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => { setView(view === 'chart' ? 'table' : 'chart') }}>
                    {view === 'chart' ? t('表格', 'Table') : t('图表', 'Chart')}
                  </Button>
                )}
              </span>
            </figcaption>
            {totals.requests === 0 ? (
              <p className="dshAnywhereEmpty">{model === ALL_MODELS
                ? (days === 1 ? t('今天还没有用量。', 'No usage today yet.') : days === 'all' ? t('暂时还没有用量记录。', 'No usage recorded yet.') : t('这段时间还没有用量。', 'No usage in this period.'))
                : t('这段时间这个模型还没有用量。', 'This model has no usage in this period.')}</p>
            ) : view === 'chart' ? (
              days === 1 && usage.daily[0] !== undefined ? (
                <TodayModelDistribution day={usage.daily[0]} series={series} other={other} metric={metric} t={t} language={language} format={money} />
              ) : (
                <>
                  <DailyChart key={`${days}-${usage.from}-${metric}`} daily={usage.daily} series={series} other={other} metric={metric} t={t} language={language} format={money} />
                  {legend.length > 0 && <Legend items={legend} metric={metric} format={money} language={language} />}
                </>
              )
            ) : <DailyTable daily={usage.daily} todayDate={today?.date} t={t} language={language} format={money} />}
          </figure>

          {history !== undefined && history.daily.length > 0 && (
            <UsageHeatmap
              daily={history.daily}
              series={series}
              other={other}
              metric={metric}
              t={t}
              language={language}
              format={money}
            />
          )}

          {usage.models.length > 0 && (
            <div className="dshAnywhereUsageCard">
              <div className="dshAnywherePanelTitle">
                <span>{t('按模型', 'By model')}</span>
                <span className="dshAnywhereSecondary dshAnywhereModelCount">
                  {t(`共 ${usage.models.length} 个模型`, `${usage.models.length} models`)}
                </span>
              </div>
              <div className="dshAnywhereTableFrame">
                <table className="dshAnywhereTable">
                  <thead>
                    <tr>
                      <th scope="col">{t('模型', 'Model')}</th>
                      <th scope="col">{t('占比', 'Share')}</th>
                      <th scope="col">{t('花费', 'Spend')}</th>
                      <th scope="col">{t('请求', 'Requests')}</th>
                      <th scope="col">{t('输入', 'Input')}</th>
                      <th scope="col">{t('输出', 'Output')}</th>
                      <th scope="col">{t('缓存', 'Cache')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.models.map((row) => {
                      const rowSpend = moneyUnits(row.amount)
                      const sharePct = totalSpendUnits > 0 ? (rowSpend / totalSpendUnits) * 100 : 0
                      return (
                        <tr key={row.model}>
                          <th scope="row" title={row.model}>
                            <span className="dshAnywhereModelCell">
                              <span className="dshAnywhereSwatch" style={{ background: colorOf(row.model) }} aria-hidden="true" />
                              <span className="dshAnywhereModelCellName">{name(row.model)}</span>
                            </span>
                          </th>
                          <td>
                            <span className="dshAnywhereShareCell">
                              <span className="dshAnywhereShareTrack" aria-hidden="true">
                                <span
                                  className="dshAnywhereShareFill"
                                  style={{ width: `${Math.max(sharePct > 0 ? 3 : 0, Math.min(100, sharePct))}%`, background: colorOf(row.model) }}
                                />
                              </span>
                              <span className="dshAnywhereSharePct">{formatSharePercent(rowSpend, totalSpendUnits)}</span>
                            </span>
                          </td>
                          <td>{formatMoney(row.amount, money)}</td>
                          <td>{formatCount(row.requests, language)}</td>
                          <td>{formatCount(row.inputTokens, language)}</td>
                          <td>{formatCount(row.outputTokens, language)}</td>
                          <td>{formatCount(row.cacheTokens, language)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                  {usage.models.length > 1 && (
                    <tfoot>
                      <tr>
                        <th scope="row">{t('合计', 'Total')}</th>
                        <td>100%</td>
                        <td>{formatMoney(totals.amount, money)}</td>
                        <td>{formatCount(totals.requests, language)}</td>
                        <td>{formatCount(totals.inputTokens, language)}</td>
                        <td>{formatCount(totals.outputTokens, language)}</td>
                        <td>{formatCount(totals.cacheTokens, language)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          <p className="dshAnywhereSecondary dshAnywhereRangeNote">
            {days === 1
              ? formatBeijingDate(usage.to, language, { month: 'short', day: 'numeric' })
              : (() => {
                const crossYear = usage.from.slice(0, 4) !== usage.to.slice(0, 4)
                const opts: Intl.DateTimeFormatOptions = crossYear
                  ? { year: 'numeric', month: 'short', day: 'numeric' }
                  : { month: 'short', day: 'numeric' }
                return `${formatBeijingDate(usage.from, language, opts)} – ${formatBeijingDate(usage.to, language, opts)}`
              })()}
            {t('，按北京时间统计，和 Tokens Anywhere 的账单一致', ', in Beijing days, the same as your Tokens Anywhere bill')}
          </p>
        </div>
      )}
    </div>
  )
}
