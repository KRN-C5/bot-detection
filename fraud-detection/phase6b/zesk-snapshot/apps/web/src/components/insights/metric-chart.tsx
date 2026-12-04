"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { formatDayKey, formatDayKeyLong } from "@/lib/insights";

export interface ChartPoint {
  date: string;
  /** null = no reading that day (unavailable); 0 = measured zero. */
  value: number | null;
}

interface MetricChartProps {
  points: ChartPoint[];
  mode: "daily" | "cumulative";
  label: string;
  format: (value: number) => string;
  formatAxis: (value: number) => string;
  /** Text for a day with no reading, for example "Not measured". */
  missingLabel: string;
  reducedMotion: boolean;
}

function lastIndexWithValue(points: ChartPoint[]): number {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (points[index]!.value !== null) return index;
  }
  return Math.max(0, points.length - 1);
}

/**
 * One series, one axis. Pointer, touch and keyboard all drive the same active day,
 * and the readout above the plot states that day's date and value in words, so the
 * value never depends on hovering.
 */
export function MetricChart({ points, mode, label, format, formatAxis, missingLabel, reducedMotion }: MetricChartProps) {
  const [active, setActive] = React.useState(() => lastIndexWithValue(points));
  const readoutId = React.useId();
  const helpId = React.useId();

  // When the data changes (filter, metric, mode) jump to the latest measured day.
  const signature = `${points.length}:${points[0]?.date}:${points.at(-1)?.date}:${label}:${mode}`;
  React.useEffect(() => {
    setActive(lastIndexWithValue(points));
  }, [signature]);

  const current = points[Math.min(active, points.length - 1)];

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const last = points.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = Math.min(last, active + 1);
    else if (event.key === "ArrowLeft") next = Math.max(0, active - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else if (event.key === "PageUp") next = Math.max(0, active - 7);
    else if (event.key === "PageDown") next = Math.min(last, active + 7);
    if (next !== null) {
      event.preventDefault();
      setActive(next);
    }
  };

  const onPointer = (state: { activeTooltipIndex?: number | string | null | undefined }) => {
    const index = Number(state?.activeTooltipIndex);
    if (Number.isInteger(index) && index >= 0 && index < points.length) setActive(index);
  };

  const common = {
    data: points,
    margin: { top: 8, right: 8, bottom: 0, left: 0 },
    accessibilityLayer: false,
    onMouseMove: onPointer,
    onClick: onPointer,
    onTouchMove: onPointer,
    onTouchStart: onPointer,
  };

  const axes = (
    <>
      <CartesianGrid vertical={false} className="ci-grid" />
      <XAxis
        dataKey="date"
        tickFormatter={formatDayKey}
        tickLine={false}
        axisLine={false}
        minTickGap={28}
        tickMargin={8}
        className="ci-axis"
      />
      <YAxis
        width={56}
        tickFormatter={formatAxis}
        tickLine={false}
        axisLine={false}
        allowDecimals={false}
        className="ci-axis"
      />
      {current ? <ReferenceLine x={current.date} className="ci-crosshair" ifOverflow="extendDomain" /> : null}
    </>
  );

  return (
    <div className="ci-chart">
      <p id={readoutId} className="ci-readout" aria-live="polite" aria-atomic="true">
        {current ? (
          <>
            <span className="ci-readout-date">{formatDayKeyLong(current.date)}</span>
            <span className="ci-readout-value">
              {current.value === null ? missingLabel : format(current.value)}
            </span>
          </>
        ) : null}
      </p>
      <div
        className="ci-plot"
        tabIndex={0}
        role="group"
        aria-roledescription="chart"
        aria-label={`${label}, ${mode === "daily" ? "daily" : "cumulative"}. Use the left and right arrow keys to move between days.`}
        aria-describedby={`${readoutId} ${helpId}`}
        onKeyDown={onKeyDown}
      >
        <span id={helpId} className="sr-only">
          Home and End jump to the first and last day. Page up and Page down move a week.
        </span>
        <ResponsiveContainer width="100%" height="100%">
          {mode === "daily" ? (
            <BarChart {...common} barCategoryGap="18%">
              {axes}
              <Bar dataKey="value" fill="currentColor" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={!reducedMotion}>
                {points.map((point, index) => (
                  <Cell key={point.date} className={index === active ? "ci-bar ci-bar-active" : "ci-bar"} />
                ))}
              </Bar>
            </BarChart>
          ) : (
            <AreaChart {...common}>
              {axes}
              <Area
                type="monotone"
                dataKey="value"
                stroke="currentColor"
                strokeWidth={2}
                fill="currentColor"
                fillOpacity={0.12}
                connectNulls={false}
                dot={false}
                activeDot={false}
                isAnimationActive={!reducedMotion}
              />
              {current && current.value !== null ? (
                <ReferenceDot x={current.date} y={current.value} r={5} className="ci-dot" />
              ) : null}
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
