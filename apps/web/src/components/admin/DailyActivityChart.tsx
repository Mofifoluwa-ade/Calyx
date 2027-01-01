'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { DailyActivity } from '@/lib/activityTypes';

type MetricKey = 'visitors' | 'pageviews' | 'walletConnections' | 'sessionActions';

const METRICS: Array<{ key: MetricKey; label: string; className: string }> = [
  { key: 'visitors', label: 'Visitors', className: 'visitors' },
  { key: 'pageviews', label: 'Pageviews', className: 'pageviews' },
  { key: 'walletConnections', label: 'Wallet connects', className: 'wallets' },
  { key: 'sessionActions', label: 'Session actions', className: 'actions' },
];

const RANGE_OPTIONS = [7, 14, 30] as const;
type RangeDays = (typeof RANGE_OPTIONS)[number];

function dayLabel(date: string, isToday: boolean) {
  if (isToday) return 'Today';
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function shortDayLabel(date: string, isToday: boolean, range: number) {
  if (isToday) return 'Today';
  const value = new Date(`${date}T00:00:00Z`);
  if (range <= 7) {
    return value.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
  }
  return value.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function shouldShowLabel(index: number, total: number, isToday: boolean) {
  if (isToday || index === 0 || index === total - 1) return true;
  if (total <= 7) return true;
  if (total <= 14) return index % 2 === 0;
  return index % 3 === 0;
}

function niceMax(value: number) {
  const steps = [4, 5, 8, 10, 15, 20, 25, 40, 50, 80, 100, 150, 200, 250, 500, 1000];
  return steps.find((step) => step >= value) ?? Math.ceil(value / 100) * 100;
}

function axisTicks(yMax: number) {
  const count = yMax <= 5 ? yMax : 5;
  return Array.from({ length: count + 1 }, (_, index) => Math.round((yMax / count) * index));
}

function dayTotal(day: DailyActivity) {
  return day.visitors + day.pageviews + day.walletConnections + day.sessionActions;
}

export function DailyActivityChart({
  daily,
  todayKey,
  emptyMessage,
}: {
  daily: DailyActivity[];
  todayKey?: string;
  emptyMessage?: string;
}) {
  const [visible, setVisible] = useState<Record<MetricKey, boolean>>({
    visitors: true,
    pageviews: true,
    walletConnections: true,
    sessionActions: true,
  });
  const [range, setRange] = useState<RangeDays>(30);
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);

  const days = daily.slice(-range);
  const allZero = days.every((day) => dayTotal(day) === 0);
  const activeMetrics = METRICS.filter((metric) => visible[metric.key]);
  const maxValue = Math.max(
    0,
    ...days.flatMap((day) => activeMetrics.map((metric) => day[metric.key])),
  );
  const yMax = niceMax(Math.max(maxValue, 1));
  const ticks = axisTicks(yMax);

  const chart = useMemo(() => {
    const width = Math.max(720, days.length * (days.length > 14 ? 36 : 56));
    const height = 280;
    const pad = { top: 18, right: 12, bottom: 42, left: 36 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const groupW = days.length ? plotW / days.length : plotW;
    return { width, height, pad, plotW, plotH, groupW };
  }, [days.length]);

  const activeDay = days.find((day) => day.date === activeDate) ?? null;

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    frame.scrollLeft = frame.scrollWidth;
  }, [range, chart.width, showTable]);

  if (days.length === 0) {
    return <p className="adm-empty">No daily history is available yet.</p>;
  }

  if (allZero) {
    return (
      <div className="adm-chart-empty">
        <div className="adm-chart-toolbar">
          <div className="adm-chart-range" role="group" aria-label="Chart range">
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                className={range === option ? 'adm-chip active' : 'adm-chip'}
                aria-pressed={range === option}
                onClick={() => setRange(option)}
              >
                {option} days
              </button>
            ))}
          </div>
        </div>
        <p className="adm-empty">{emptyMessage ?? `No site activity was recorded in the last ${range} days. Counts will appear here after visitors browse the public site.`}</p>
        <div className="adm-sr-only">
          <table>
            <caption>Daily comparison for the last {range} days</caption>
            <thead>
              <tr>
                <th>Day</th>
                {METRICS.map((metric) => <th key={metric.key}>{metric.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.date}>
                  <td>{day.date}</td>
                  <td>{day.visitors}</td>
                  <td>{day.pageviews}</td>
                  <td>{day.walletConnections}</td>
                  <td>{day.sessionActions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="adm-chart">
      <div className="adm-chart-toolbar">
        <div className="adm-chart-range" role="group" aria-label="Chart range">
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              className={range === option ? 'adm-chip active' : 'adm-chip'}
              aria-pressed={range === option}
              onClick={() => {
                setRange(option);
                setActiveDate(null);
              }}
            >
              {option} days
            </button>
          ))}
        </div>
        <div className="adm-chart-legend" role="group" aria-label="Chart metrics">
          {METRICS.map((metric) => {
            const on = visible[metric.key];
            return (
              <button
                key={metric.key}
                type="button"
                className={on ? `adm-chart-key ${metric.className} on` : `adm-chart-key ${metric.className}`}
                aria-pressed={on}
                onClick={() => {
                  setVisible((previous) => {
                    const next = { ...previous, [metric.key]: !previous[metric.key] };
                    if (!Object.values(next).some(Boolean)) return previous;
                    return next;
                  });
                }}
              >
                <i aria-hidden="true" />
                {metric.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="adm-btn adm-btn-ghost adm-btn-sm"
          aria-pressed={showTable}
          onClick={() => setShowTable((value) => !value)}
        >
          {showTable ? 'View as chart' : 'View as table'}
        </button>
      </div>

      {showTable ? (
        <div className="adm-table-wrap">
          <table className="adm-table adm-daily-table">
            <thead>
              <tr>
                <th>Day</th>
                <th>Visitors</th>
                <th>Pageviews</th>
                <th>Wallet connects</th>
                <th>Session actions</th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((day) => {
                const isToday = day.date === todayKey;
                return (
                  <tr key={day.date} className={isToday ? 'adm-day-today' : undefined}>
                    <td>
                      <strong>{dayLabel(day.date, isToday)}</strong>
                      <small>{day.date}</small>
                    </td>
                    <td>{day.visitors}</td>
                    <td>{day.pageviews}</td>
                    <td>{day.walletConnections}</td>
                    <td>{day.sessionActions}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-chart-frame" ref={frameRef}>
          <div className="adm-chart-plot" style={{ minWidth: chart.width }}>
          <svg
            className="adm-chart-svg"
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            role="img"
            aria-label={`${range} day comparison of visitors, pageviews, wallet connects, and session actions`}
          >
            {ticks.map((tick) => {
              const y = chart.pad.top + chart.plotH - (tick / yMax) * chart.plotH;
              return (
                <g key={tick}>
                  <line
                    x1={chart.pad.left}
                    x2={chart.width - chart.pad.right}
                    y1={y}
                    y2={y}
                    className="adm-chart-grid"
                  />
                  <text x={chart.pad.left - 8} y={y + 3} className="adm-chart-axis" textAnchor="end">
                    {tick}
                  </text>
                </g>
              );
            })}

            {days.map((day, index) => {
              const isToday = day.date === todayKey;
              const groupX = chart.pad.left + index * chart.groupW;
              const innerPad = Math.min(10, chart.groupW * 0.12);
              const bars = Math.max(activeMetrics.length, 1);
              const gap = 3;
              const barW = Math.max(4, (chart.groupW - innerPad * 2 - gap * (bars - 1)) / bars);
              const isActive = activeDate === day.date;
              return (
                <g key={day.date}>
                  {isToday && (
                    <rect
                      x={groupX + 2}
                      y={chart.pad.top}
                      width={chart.groupW - 4}
                      height={chart.plotH}
                      className="adm-chart-today"
                      rx="8"
                    />
                  )}
                  {activeMetrics.map((metric, metricIndex) => {
                    const value = day[metric.key];
                    const barH = yMax === 0 ? 0 : (value / yMax) * chart.plotH;
                    const x = groupX + innerPad + metricIndex * (barW + gap);
                    const y = chart.pad.top + chart.plotH - barH;
                    return (
                      <rect
                        key={metric.key}
                        x={x}
                        y={y}
                        width={barW}
                        height={Math.max(barH, value > 0 ? 2 : 0)}
                        rx="3"
                        className={`adm-chart-bar ${metric.className}${isActive ? ' active' : ''}`}
                      />
                    );
                  })}
                  {shouldShowLabel(index, days.length, isToday) && (
                    <text
                      x={groupX + chart.groupW / 2}
                      y={chart.height - 16}
                      className={isToday ? 'adm-chart-day-label today' : 'adm-chart-day-label'}
                      textAnchor="middle"
                    >
                      {shortDayLabel(day.date, isToday, range)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          <div
            className="adm-chart-hits"
            style={{
              top: `${(chart.pad.top / chart.height) * 100}%`,
              right: `${(chart.pad.right / chart.width) * 100}%`,
              bottom: `${(chart.pad.bottom / chart.height) * 100}%`,
              left: `${(chart.pad.left / chart.width) * 100}%`,
              gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
            }}
          >
            {days.map((day) => {
              const isToday = day.date === todayKey;
              return (
                <button
                  key={day.date}
                  type="button"
                  className="adm-chart-day"
                  aria-label={`${dayLabel(day.date, isToday)}: ${day.visitors} visitors, ${day.pageviews} pageviews, ${day.walletConnections} wallet connects, ${day.sessionActions} session actions`}
                  onMouseEnter={() => setActiveDate(day.date)}
                  onMouseLeave={() => setActiveDate((current) => (current === day.date ? null : current))}
                  onFocus={() => setActiveDate(day.date)}
                  onBlur={() => setActiveDate((current) => (current === day.date ? null : current))}
                />
              );
            })}
          </div>

          {activeDay && (
            <div className="adm-chart-tooltip" role="status">
              <strong>{dayLabel(activeDay.date, activeDay.date === todayKey)}</strong>
              <small>{activeDay.date} UTC</small>
              <dl>
                {METRICS.map((metric) => (
                  <div key={metric.key}>
                    <dt>
                      <i className={metric.className} aria-hidden="true" />
                      {metric.label}
                    </dt>
                    <dd>{activeDay[metric.key]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          </div>
        </div>
      )}

      <div className="adm-sr-only">
        <table>
          <caption>Daily comparison for the last {range} days</caption>
          <thead>
            <tr>
              <th>Day</th>
              {METRICS.map((metric) => <th key={metric.key}>{metric.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <td>{dayLabel(day.date, day.date === todayKey)}</td>
                <td>{day.visitors}</td>
                <td>{day.pageviews}</td>
                <td>{day.walletConnections}</td>
                <td>{day.sessionActions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
