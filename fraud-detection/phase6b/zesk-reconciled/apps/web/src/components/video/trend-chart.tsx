"use client";

import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { compactCount, fullCount } from "@/lib/campaign-insights";

export interface TrendSeries {
  key: string;
  label: string;
  color: string;
  axis?: "left" | "right";
  kind?: "area" | "line";
  format?: (value: number) => string;
}

const stamp = (ms: number, long = false) => new Intl.DateTimeFormat("en-IN", long ? { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short" }).format(new Date(ms));

/**
 * Readings over time on a true time axis, so uneven gaps between readings look uneven.
 * Points are the stored readings; nothing is interpolated into the data. Loaded on demand.
 */
export function TrendChart({ data, series, animate, label }: { data: Array<Record<string, number | null>>; series: TrendSeries[]; animate: boolean; label: string }) {
  const right = series.some((entry) => entry.axis === "right");
  return (
    <div className="chart ws-chart" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: right ? 0 : 6, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--hairline)" />
          <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(value: number) => stamp(value)} tickLine={false} axisLine={false} minTickGap={40} tick={{ fill: "var(--text-subtle)", fontSize: 11 }} dy={6} />
          <YAxis yAxisId="left" tickFormatter={series[0]?.format ?? compactCount} tickLine={false} axisLine={false} width={40} tick={{ fill: "var(--text-subtle)", fontSize: 11 }} tickCount={4} />
          {right ? <YAxis yAxisId="right" orientation="right" tickFormatter={series.find((entry) => entry.axis === "right")?.format ?? compactCount} tickLine={false} axisLine={false} width={40} tick={{ fill: "var(--text-subtle)", fontSize: 11 }} tickCount={4} /> : null}
          <Tooltip content={<TrendTip series={series} />} cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }} isAnimationActive={false} />
          {series.map((entry) =>
            entry.kind === "line" ? (
              <Line key={entry.key} yAxisId={entry.axis ?? "left"} type="monotone" dataKey={entry.key} stroke={entry.color} strokeWidth={1.75} dot={{ r: 2.5, strokeWidth: 0, fill: entry.color }} activeDot={{ r: 4, strokeWidth: 0 }} connectNulls isAnimationActive={animate} animationDuration={420} />
            ) : (
              <Area key={entry.key} yAxisId={entry.axis ?? "left"} type="monotone" dataKey={entry.key} stroke={entry.color} strokeWidth={1.75} fill={entry.color} fillOpacity={0.1} dot={{ r: 2.5, strokeWidth: 0, fill: entry.color }} activeDot={{ r: 4, strokeWidth: 0 }} connectNulls isAnimationActive={animate} animationDuration={420} />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function TrendTip({ active, payload, label, series }: { active?: boolean; payload?: Array<{ dataKey?: string | number; value?: number | null }>; label?: number; series: TrendSeries[] }) {
  if (!active || !payload?.length || label === undefined) return null;
  return (
    <div className="os-pop chart-tip">
      <p>{stamp(label, true)}</p>
      {series.map((entry) => {
        const value = payload.find((row) => row.dataKey === entry.key)?.value;
        if (value === null || value === undefined) return null;
        return (
          <span key={entry.key}>
            <i className="ws-dot" style={{ background: entry.color }} aria-hidden />
            {entry.label}
            <b className="tabular-nums">{(entry.format ?? fullCount)(value)}</b>
          </span>
        );
      })}
    </div>
  );
}
