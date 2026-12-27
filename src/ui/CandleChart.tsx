import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CandlestickSeries, HistogramSeries, LineStyle, TickMarkType, createChart } from 'lightweight-charts'
import type { IChartApi, IPriceLine, ISeriesApi, UTCTimestamp } from 'lightweight-charts'
import { INTERVALS, marketKey } from '@tape/core/ids'
import type { Base, Interval, VenueId } from '@tape/core/ids'
import { useFrameEffect } from '#/client/hooks'
import { VENUES } from '#/site'
import { reducedMotion } from '#/wallet/motion'
import { CHART_KEYS, ZOOM, candleSummary, ownKey, showing, spokenCandle, stepTo, zoomed } from './chart-keys'
import { formatChartTick, formatChartTime, formatCompact, formatPrice } from './format'
import { Panel, Segmented } from './Panel'
import { TopicStatus } from './PanelStatus'
import { candlesQuery, marketQuery } from './queries'
import { VenueLogo } from './VenueLogo'

type Bar = {
  readonly time: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  readonly volume: number
}

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- lightweight-charts brands UTCTimestamp and has no constructor for it
const chartTime = (seconds: number) => seconds as UTCTimestamp

const MARKS = {
  [TickMarkType.Year]: 'year',
  [TickMarkType.Month]: 'month',
  [TickMarkType.DayOfMonth]: 'day',
  [TickMarkType.Time]: 'time',
  [TickMarkType.TimeWithSeconds]: 'seconds',
} as const

const RIGHT_OFFSET = 3

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

interface Series {
  chart: IChartApi
  candles: ISeriesApi<'Candlestick'>
  volume: ISeriesApi<'Histogram'>
  last: IPriceLine
  lastTime: number
}

const showLast = (plot: Series, bar: { readonly open: number; readonly close: number }) => {
  const color = bar.close >= bar.open ? css('--bid') : css('--ask')
  plot.last.applyOptions({ price: bar.close, color, axisLabelColor: color, lineVisible: true, axisLabelVisible: true })
}

function barAt(plot: Series, index: number): Bar | null {
  const candle = plot.candles.data()[index]
  const volume = plot.volume.data()[index]
  if (!candle || !('open' in candle) || typeof candle.time !== 'number' || !volume || !('value' in volume)) return null
  const { time, open, high, low, close } = candle
  return { time, open, high, low, close, volume: volume.value }
}

export function CandleChart({
  venue,
  base,
  interval,
  onInterval,
}: {
  venue: VenueId
  base: Base
  interval: Interval
  onInterval: (i: Interval) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const series = useRef<Series | null>(null)
  const history = useQuery(candlesQuery(venue, base, interval))
  const spec = useQuery(marketQuery(venue, base)).data
  const decimals = spec?.scale.px
  const [latest, setLatest] = useState<Bar | null>(null)
  const [shown, setShown] = useState<Bar | null>(null)
  const [spoken, setSpoken] = useState('')
  const pointer = useRef(false)
  const descriptionId = useId()

  useEffect(() => {
    const el = host.current
    if (!el) return
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { color: 'transparent' },
        textColor: css('--level3'),
        fontFamily: css('--font-sans'),
        fontSize: 11,
        attributionLogo: false,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: css('--rule') } },
      rightPriceScale: { borderColor: css('--rule') },
      timeScale: {
        borderColor: css('--rule'),
        timeVisible: true,
        secondsVisible: false,
        barSpacing: 10,
        rightOffset: RIGHT_OFFSET,
        tickMarkFormatter: (time: UTCTimestamp, mark: TickMarkType) => formatChartTick(time, MARKS[mark]),
      },
      localization: { timeFormatter: (time: UTCTimestamp) => formatChartTime(time) },
      kineticScroll: { touch: !reducedMotion(), mouse: false },
      crosshair: { vertLine: { color: css('--level3') }, horzLine: { color: css('--level3') } },
    })
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: css('--bid'),
      downColor: css('--ask'),
      borderVisible: false,
      wickUpColor: css('--bid'),
      wickDownColor: css('--ask'),
      priceLineVisible: false,
      lastValueVisible: false,
    })
    // lightweight-charts picks white or black for a series' own last value label and takes no text color for it.
    const last = candles.createPriceLine({
      price: 0,
      lineVisible: false,
      axisLabelVisible: false,
      lineStyle: LineStyle.Dashed,
      lineWidth: 1,
      axisLabelTextColor: css('--ink-contrast'),
    })
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: '',
      priceFormat: { type: 'volume' },
      color: css('--rule'),
      lastValueVisible: false,
      priceLineVisible: false,
    })
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
    series.current = { chart, candles, volume, last, lastTime: 0 }
    chart.subscribeCrosshairMove((param) => {
      pointer.current = param.point !== undefined
      const candle = param.seriesData.get(candles)
      const traded = param.seriesData.get(volume)
      setShown(
        candle && 'open' in candle && traded && 'value' in traded && typeof param.time === 'number'
          ? {
              time: param.time,
              open: candle.open,
              high: candle.high,
              low: candle.low,
              close: candle.close,
              volume: traded.value,
            }
          : null,
      )
    })
    const dismiss = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || !pointer.current) return
      pointer.current = false
      chart.clearCrosshairPosition()
      setShown(null)
    }
    window.addEventListener('keydown', dismiss)
    return () => {
      window.removeEventListener('keydown', dismiss)
      series.current = null
      chart.remove()
    }
  }, [])

  useEffect(() => {
    const plot = series.current
    if (!plot || history.data) return
    plot.chart.clearCrosshairPosition()
    setShown(null)
    setSpoken('')
    plot.candles.setData([])
    plot.volume.setData([])
    plot.last.applyOptions({ lineVisible: false, axisLabelVisible: false })
    plot.lastTime = 0
  }, [history.data])

  useEffect(() => {
    const plot = series.current
    if (!plot || !history.data) return
    plot.chart.clearCrosshairPosition()
    setShown(null)
    setSpoken('')
    plot.candles.setData(
      history.data.map((bar) => ({
        time: chartTime(bar.time),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      })),
    )
    plot.volume.setData(
      history.data.map((bar) => ({
        time: chartTime(bar.time),
        value: bar.volume,
        color: bar.close >= bar.open ? css('--bid-volume') : css('--ask-volume'),
      })),
    )
    const newest = history.data.at(-1)
    if (newest) showLast(plot, newest)
    plot.lastTime = newest?.time ?? 0
    setLatest(newest ?? null)
    if (reducedMotion()) plot.chart.timeScale().scrollToPosition(RIGHT_OFFSET, false)
    else plot.chart.timeScale().scrollToRealTime()
  }, [history.data])

  useEffect(() => {
    if (decimals === undefined) return
    const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: decimals })
    series.current?.chart.applyOptions({
      localization: {
        priceFormatter: (price: number) => format.format(price),
        timeFormatter: (time: UTCTimestamp) => formatChartTime(time),
      },
    })
    series.current?.candles.applyOptions({
      priceFormat: { type: 'price', precision: decimals, minMove: 10 ** -decimals },
    })
  }, [decimals])

  useFrameEffect({ kind: 'candle', market: marketKey(venue, base), interval }, (frame) => {
    const plot = series.current
    if (!plot?.lastTime) return
    for (const bar of frame.bars) {
      if (bar.time < plot.lastTime) continue
      plot.candles.update({
        time: chartTime(bar.time),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      })
      plot.volume.update({
        time: chartTime(bar.time),
        value: bar.volume,
        color: bar.close >= bar.open ? css('--bid-volume') : css('--ask-volume'),
      })
      showLast(plot, bar)
      plot.lastTime = bar.time
      setLatest(bar)
    }
  })

  // lightweight-charts' setCrosshairPosition and clearCrosshairPosition do not call subscribeCrosshairMove, so the keys set the legend here.
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const plot = series.current
    if (!plot || !ownKey(event)) return
    if (event.key === 'Escape') {
      if (!shown) return
      plot.chart.clearCrosshairPosition()
      setShown(null)
      setSpoken('')
      event.preventDefault()
      return
    }
    const count = plot.candles.data().length
    const found = shown ? plot.candles.data().findIndex((item) => item.time === shown.time) : -1
    const at = found < 0 ? null : found
    const timeScale = plot.chart.timeScale()
    const range = timeScale.getVisibleLogicalRange()
    const factor = ZOOM[event.key]
    if (factor !== undefined) {
      event.preventDefault()
      if (range) timeScale.setVisibleLogicalRange(zoomed(range, factor, at ?? count - 1))
      return
    }
    const index = stepTo(event.key, at, count)
    if (index === null) return
    event.preventDefault()
    const bar = barAt(plot, index)
    if (!bar) return
    // lightweight-charts keeps the crosshair on the visible bars, so the range moves to the bar first.
    const moved = range && showing(range, index)
    if (moved) timeScale.setVisibleLogicalRange(moved)
    plot.chart.setCrosshairPosition(bar.close, chartTime(bar.time), plot.candles)
    setShown(bar)
    if (decimals !== undefined) setSpoken(spokenCandle(formatChartTime(bar.time), bar, decimals))
  }

  const onBlur = () => {
    if (pointer.current || !shown) return
    series.current?.chart.clearCrosshairPosition()
    setShown(null)
  }

  const onLatest = !shown || shown.time === latest?.time
  const legend = onLatest ? latest : shown
  const summary = history.data && decimals !== undefined ? candleSummary(history.data, decimals) : ''

  return (
    <Panel
      title="Chart"
      status={
        <TopicStatus
          topic={{ kind: 'candle', market: marketKey(venue, base), interval }}
          error={history.isError ? 'Could not load history.' : null}
          onRetry={() => void history.refetch()}
        />
      }
      lead={
        <div className="contents flex-wrap items-center gap-x-5 self-stretch sm:flex lg:flex-nowrap">
          <Segmented
            tabs="roomy"
            label="Interval"
            value={interval}
            onChange={onInterval}
            options={INTERVALS.map((option) => ({ value: option, label: option }))}
          />
          <div className="order-last min-h-lh basis-full text-sm sm:contents">
            {history.data && legend && decimals !== undefined && (
              <Ohlc
                bar={legend}
                decimals={decimals}
                name={onLatest ? 'Latest candle' : `Candle ${formatChartTime(legend.time)}`}
              />
            )}
          </div>
        </div>
      }
      className="@container"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 flex items-center justify-center gap-4 opacity-10"
      >
        <VenueLogo venue={venue} size={72} />
        <span className="text-2xl font-semibold text-level1">{VENUES[venue].label}</span>
      </span>
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- WAI-ARIA has no role for a chart read by keys; the keys move lightweight-charts' crosshair from here */}
      <div
        ref={host}
        role="group"
        aria-label={`${base}${spec ? `-${spec.quote}` : ''} ${interval} candles, ${VENUES[venue].label}`}
        aria-describedby={descriptionId}
        // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- WAI-ARIA has no role for a chart read by keys; the keys move lightweight-charts' crosshair from here
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={onBlur}
        className="absolute inset-0 isolate focus-visible:-outline-offset-2!"
      />
      <p id={descriptionId} className="sr-only">
        {`${summary} ${CHART_KEYS}`.trim()}
      </p>
      <p aria-live="polite" className="sr-only">
        {spoken}
      </p>
      {spec && (
        <span className="pointer-events-none absolute top-1.5 left-1.5 flex items-center gap-1.5 rounded-md bg-surface px-1.5 py-1 text-sm font-medium text-level1">
          <VenueLogo venue={venue} size={14} />
          {`${base}-${spec.quote} · ${VENUES[venue].label}`}
        </span>
      )}
    </Panel>
  )
}

function Ohlc({ bar, decimals, name }: { bar: Bar; decimals: number; name: string }) {
  return (
    <div role="group" aria-label={name}>
      <dl className="flex flex-wrap gap-x-3 text-sm lg:flex-nowrap">
        {(
          [
            ['O', 'Open', formatPrice(bar.open, decimals)],
            ['H', 'High', formatPrice(bar.high, decimals)],
            ['L', 'Low', formatPrice(bar.low, decimals)],
            ['C', 'Close', formatPrice(bar.close, decimals)],
            ['V', 'Volume', formatCompact(bar.volume)],
          ] as const
        ).map(([mark, title, value]) => (
          <div key={mark} className="flex gap-1 last:max-sm:min-w-16">
            <dt className="text-level3">
              <abbr title={title} className="no-underline">
                {mark}
              </abbr>
            </dt>
            <dd className="num text-level1">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
