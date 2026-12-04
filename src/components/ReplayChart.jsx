import { CandlestickSeries, ColorType, createChart, createSeriesMarkers, HistogramSeries, LineStyle } from 'lightweight-charts';
import { useEffect, useRef } from 'react';
import { MARKET_TZ } from '../lib/candles.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const timeLabel = new Intl.DateTimeFormat('en-US', { timeZone: MARKET_TZ, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const tickTime = new Intl.DateTimeFormat('en-US', { timeZone: MARKET_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const tickDay = new Intl.DateTimeFormat('en-US', { timeZone: MARKET_TZ, month: 'short', day: 'numeric' });

/**
 * Candlestick chart for replay. `bars` grows one step at a time; appending/updating the last bar
 * is done incrementally so playback stays smooth. Times are shown in New York time.
 *
 * lines: [{ price, color, title, dashed }]   markers: lightweight-charts series markers
 */
export default function ReplayChart({ bars, lines = [], markers = [], precision = 2, minMove = 0.01 }) {
  const box = useRef(null);
  const api = useRef(null);

  // Create the chart once.
  useEffect(() => {
    const chart = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: css('--panel') }, textColor: css('--muted'), fontFamily: 'inherit' },
      grid: { vertLines: { color: css('--border') + '80' }, horzLines: { color: css('--border') + '80' } },
      rightPriceScale: { borderColor: css('--border') },
      timeScale: {
        borderColor: css('--border'),
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        tickMarkFormatter: (t, type) => (type <= 2 ? tickDay : tickTime).format(new Date(t * 1000)),
      },
      localization: { timeFormatter: (t) => timeLabel.format(new Date(t * 1000)) },
      crosshair: { mode: 0 },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: css('--pos'), downColor: css('--neg'), borderVisible: false,
      wickUpColor: css('--pos'), wickDownColor: css('--neg'),
    });
    const volume = chart.addSeries(HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    api.current = { chart, candles, volume, markers: createSeriesMarkers(candles, []), lines: [], len: 0, first: null };
    return () => chart.remove();
  }, []);

  useEffect(() => {
    api.current.candles.applyOptions({ priceFormat: { type: 'price', precision, minMove } });
  }, [precision, minMove]);

  // Bars: incremental update when possible, full reset otherwise.
  useEffect(() => {
    const a = api.current;
    const volOf = (b) => ({ time: b.time, value: b.volume || 0, color: (b.close >= b.open ? css('--pos') : css('--neg')) + '55' });
    const sameStart = bars.length && a.first === bars[0].time;
    if (sameStart && (bars.length === a.len || bars.length === a.len + 1)) {
      const last = bars[bars.length - 1];
      if (bars.length === a.len + 1 && a.len > 0) {
        // finalize the previous bar too (it may have changed on the step that completed it)
        a.candles.update(bars[bars.length - 2]);
      }
      a.candles.update(last);
      a.volume.update(volOf(last));
    } else {
      a.candles.setData(bars);
      a.volume.setData(bars.map(volOf));
      if (bars.length) a.chart.timeScale().setVisibleLogicalRange({ from: bars.length - 120, to: bars.length + 8 });
    }
    a.len = bars.length;
    a.first = bars[0]?.time ?? null;
  }, [bars]);

  useEffect(() => {
    api.current.markers.setMarkers(markers);
  }, [markers]);

  useEffect(() => {
    const a = api.current;
    a.lines.forEach((l) => a.candles.removePriceLine(l));
    a.lines = lines
      .filter((l) => Number.isFinite(l.price))
      .map((l) =>
        a.candles.createPriceLine({
          price: l.price, color: l.color, title: l.title, lineWidth: 1,
          lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid, axisLabelVisible: true,
        })
      );
  }, [lines]);

  return <div ref={box} className="replay-chart" />;
}
