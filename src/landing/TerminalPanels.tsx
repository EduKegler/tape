import { marketKey } from '@tape/core/ids'
import { CandleChart } from '#/ui/CandleChart'
import { DepthChart } from '#/ui/DepthChart'
import { OrderBook } from '#/ui/OrderBook'
import { Trades } from '#/ui/Trades'
import { VenueStrip } from '#/ui/VenueStrip'
import { BTC } from './market'
import { nameOf } from './words'
import styles from './landing.module.css'

const MARKET = marketKey('hyperliquid', BTC)
const ignore = () => {}

export default function TerminalPanels() {
  return (
    <div data-venue="hyperliquid" className={styles.panels}>
      <div className={styles.strip}>
        <VenueStrip base={BTC} current="hyperliquid" />
      </div>
      <div className={styles.candles}>
        <CandleChart venue="hyperliquid" base={BTC} interval="1m" onInterval={ignore} />
      </div>
      <div className={styles.depth}>
        <DepthChart market={MARKET} base={BTC} />
      </div>
      <div className={styles.book}>
        <OrderBook market={MARKET} group="" onGroup={ignore} />
      </div>
      <div className={styles.trades}>
        <Trades market={MARKET} source={`${BTC} · ${nameOf('hyperliquid')}`} />
      </div>
    </div>
  )
}
