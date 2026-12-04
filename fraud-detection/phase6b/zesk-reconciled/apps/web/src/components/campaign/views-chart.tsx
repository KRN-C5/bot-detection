"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PLATFORM_NAMES, PLATFORM_TONES, PlatformIcon } from "@/components/os/platform-icon";
import { compactCount, fullCount } from "@/lib/campaign-insights";

const dayLabel = (date: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** Stacked area of cumulative verified views by platform. Loaded on demand; see LazyChart. */
export function ViewsChart({ data, keys, animate, label }: { data: Array<Record<string, number | string>>; keys: string[]; animate: boolean; label: string }) {
  return (
    <div className="chart" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <defs>
            {keys.map((key) => (
              <linearGradient key={key} id={`fill-${key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={PLATFORM_TONES[key]} stopOpacity={0.38} />
                <stop offset="100%" stopColor={PLATFORM_TONES[key]} stopOpacity={0.03} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke="var(--hairline)" />
          <XAxis dataKey="date" tickFormatter={dayLabel} tickLine={false} axisLine={false} minTickGap={36} tick={{ fill: "var(--text-subtle)", fontSize: 11 }} dy={6} />
          <YAxis tickFormatter={compactCount} tickLine={false} axisLine={false} width={40} tick={{ fill: "var(--text-subtle)", fontSize: 11 }} tickCount={4} />
          <Tooltip content={<ChartTip keys={keys} />} cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }} isAnimationActive={false} />
          {keys.map((key) => (
            <Area
              key={key}
              type="monotone"
              dataKey={key}
              stackId="views"
              stroke={PLATFORM_TONES[key] ?? "var(--text)"}
              strokeWidth={1.75}
              fill={`url(#fill-${key})`}
              isAnimationActive={animate}
              animationDuration={520}
              animationEasing="ease-out"
              activeDot={{ r: 3.5, strokeWidth: 0 }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function ChartTip({ active, payload, label, keys }: { active?: boolean; payload?: Array<{ dataKey?: string | number; value?: number }>; label?: string; keys: string[] }) {
  if (!active || !payload?.length || !label) return null;
  const rows = keys.map((key) => ({ key, value: Number(payload.find((entry) => entry.dataKey === key)?.value ?? 0) })).filter((row) => row.value > 0);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return (
    <div className="os-pop chart-tip">
      <p>{dayLabel(label)}</p>
      {rows.map((row) => (
        <span key={row.key}>
          <PlatformIcon platform={row.key} size={12} tone />
          {PLATFORM_NAMES[row.key] ?? row.key}
          <b className="tabular-nums">{fullCount(row.value)}</b>
        </span>
      ))}
      {rows.length > 1 ? (
        <span className="chart-tip-total">
          Total
          <b className="tabular-nums">{fullCount(total)}</b>
        </span>
      ) : null}
    </div>
  );
}
