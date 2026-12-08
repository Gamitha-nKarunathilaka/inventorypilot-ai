import { useEffect, useId, useRef, useState } from "react";
import {
  buildDailyMovements,
  categoryChartRows,
  chartTicks,
} from "../lib/inventoryAnalytics.js";

const number = new Intl.NumberFormat("en-GB");
const compact = new Intl.NumberFormat("en-GB", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const money = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  currencyDisplay: "code",
  maximumFractionDigits: 2,
});
const shortDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});
const colors = ["#22d3ee", "#38bdf8", "#a78bfa", "#34d399", "#fbbf24", "#fb7185"];
const detailsClass = "mt-4 text-xs text-slate-400";
const tableClass = "mt-3 w-full text-left text-xs tabular-nums";

function ChartCanvas({ title, description, height = 254, children }) {
  const host = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  const [width, setWidth] = useState(480);

  useEffect(() => {
    const element = host.current;
    if (!element) return undefined;
    const measure = () => setWidth(Math.max(380, Math.floor(element.clientWidth)));
    measure();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  return (
    <div ref={host} className="mt-5 min-w-0">
      <div
        role="region"
        aria-label={`${title}; scroll horizontally on small screens`}
        tabIndex={0}
        className="overflow-x-auto rounded focus-visible:outline-2 focus-visible:outline-cyan-300"
      >
        <svg
          role="img"
          aria-labelledby={`${titleId} ${descriptionId}`}
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          style={{ display: "block", width, height, maxWidth: "none" }}
        >
          <title id={titleId}>{title}</title>
          <desc id={descriptionId}>{description}</desc>
          {children(width, height)}
        </svg>
      </div>
    </div>
  );
}

function Grid({ ticks, left, right, top, bottom, label }) {
  const maximum = ticks.at(-1);
  return (
    <g>
      <text x={left} y={12} fill="#8da6b9" fontSize={11}>{label}</text>
      {ticks.map((tick) => {
        const y = bottom - tick / maximum * (bottom - top);
        return (
          <g key={tick}>
            <line x1={left} x2={right} y1={y} y2={y} stroke="#214052" strokeWidth={1} />
            <text x={left - 9} y={y + 4} textAnchor="end" fill="#9bb2c5" fontSize={11}>
              {compact.format(tick)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export function CategoryBars({ categories, metric }) {
  const rows = categoryChartRows(categories, metric);
  const ticks = chartTicks(Math.max(0, ...rows.map((row) => row[metric])));
  const format = (value) => metric === "value" ? money.format(value) : number.format(value);

  return (
    <>
      <ChartCanvas
        title={metric === "value" ? "Stock value by category" : "Stock units by category"}
        description="Vertical bars compare current category totals. Exact values are available below the chart."
      >
        {(width, height) => {
          const left = 51;
          const right = width - 14;
          const top = 29;
          const bottom = height - 45;
          const slot = (right - left) / Math.max(1, rows.length);
          const barWidth = Math.min(66, slot * 0.62);
          const maximum = ticks.at(-1);

          return (
            <>
              <Grid ticks={ticks} left={left} right={right} top={top} bottom={bottom}
                label={metric === "value" ? "Value (LKR)" : "Units"} />
              {rows.map((row, index) => {
                const x = left + slot * (index + 0.5);
                const barHeight = row[metric] / maximum * (bottom - top);
                const labelLimit = Math.max(4, Math.min(14, Math.floor(slot / 6.5) - 1));
                const label = row.name.length > labelLimit
                  ? `${row.name.slice(0, labelLimit - 1)}…`
                  : row.name;
                return (
                  <g key={row.isOther ? "other" : row.name}>
                    <rect x={x - barWidth / 2} y={bottom - barHeight} width={barWidth}
                      height={barHeight} rx={3} fill="#06c9e7">
                      <title>{row.name}: {format(row[metric])}</title>
                    </rect>
                    <text x={x} y={bottom - barHeight - 8} textAnchor="middle" fill="#e6f6ff" fontSize={11} fontWeight={600}>
                      {compact.format(row[metric])}
                    </text>
                    <text x={x} y={bottom + 20} textAnchor="middle" fill="#a9bece" fontSize={11}>
                      <title>{row.name}</title>
                      {label}
                    </text>
                  </g>
                );
              })}
            </>
          );
        }}
      </ChartCanvas>

      <details className={detailsClass}>
        <summary className="cursor-pointer rounded text-cyan-300">View category values</summary>
        <table className={tableClass}>
          <thead><tr><th scope="col" className="py-2">Category</th><th scope="col" className="py-2 text-right">{metric === "value" ? "Stock value" : "Units"}</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.isOther ? "other" : row.name}>
                <th scope="row" className="py-2 font-normal">{row.name}</th>
                <td className="py-2 text-right">{format(row[metric])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

export function ValueShareDonut({ categories, total }) {
  const rows = categoryChartRows(categories, "value");
  const slices = rows.map((row, index) => {
    const share = total > 0 ? row.value / total * 100 : 0;
    const previousValue = rows
      .slice(0, index)
      .reduce((sum, item) => sum + item.value, 0);
    const start = total > 0 ? previousValue / total * 100 : 0;
    return { ...row, share, start, color: colors[index % colors.length] };
  });

  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-5">
      <div className="relative grid h-40 w-40 shrink-0 place-items-center">
        <svg viewBox="0 0 160 160" role="img" aria-label={`Inventory value share. Total ${money.format(total)}.`}
          width={160} height={160} style={{ width: 160, height: 160 }}>
          <circle cx={80} cy={80} r={65} fill="none" stroke="#193444" strokeWidth={23} />
          {slices.filter((slice) => slice.share > 0).map((slice) => (
            <circle key={slice.isOther ? "other" : slice.name} cx={80} cy={80} r={65}
              fill="none" stroke={slice.color} strokeWidth={23} pathLength={100}
              strokeDasharray={`${slice.share} ${100 - slice.share}`}
              strokeDashoffset={-slice.start} transform="rotate(-90 80 80)">
              <title>{slice.name}: {money.format(slice.value)} ({slice.share.toFixed(1)}%)</title>
            </circle>
          ))}
        </svg>
        <div className="pointer-events-none absolute text-center">
          <p className="text-xs text-slate-300">LKR</p>
          <p className="mt-1 text-2xl font-semibold text-white" title={money.format(total)}>{compact.format(total)}</p>
          <p className="mt-1 text-[10px] text-slate-400">Current value</p>
        </div>
      </div>

      <ul className="min-w-40 flex-1 space-y-3">
        {slices.map((slice) => (
          <li key={slice.isOther ? "other" : slice.name} className="text-xs">
            <div className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: slice.color }} />
              <span className="min-w-0 flex-1 break-words text-slate-200">{slice.name}</span>
              <span className="tabular-nums text-slate-300">{slice.share.toFixed(1)}%</span>
            </div>
            <p className="ml-4 mt-1 tabular-nums text-slate-400">{money.format(slice.value)}</p>
          </li>
        ))}
      </ul>
      {total === 0 && <p className="w-full text-center text-xs text-slate-400">Current quantities and prices give a stock value of zero.</p>}
    </div>
  );
}

export function StockValueBars({ products, onViewHistory }) {
  const maximum = Math.max(0, ...products.map((product) => product.price * product.quantity));
  return (
    <ul className="mt-6 space-y-5">
      {products.map((product) => {
        const value = product.price * product.quantity;
        return (
          <li key={product.id}>
            <div className="mb-2 flex items-start justify-between gap-3 text-xs">
              <button type="button" onClick={() => onViewHistory(product)}
                aria-label={`View history for ${product.name} (${product.sku})`}
                className="min-w-0 rounded text-left text-sm font-medium break-words text-slate-100 hover:text-cyan-300">
                {product.name}
              </button>
              <span className="shrink-0 tabular-nums text-slate-300" title={money.format(value)}>LKR {compact.format(value)}</span>
            </div>
            <div aria-hidden="true" className="h-3 overflow-hidden rounded-sm bg-slate-800">
              <div className="h-full rounded-sm bg-cyan-400" style={{ width: `${maximum > 0 ? value / maximum * 100 : 0}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">{product.sku} · {number.format(product.quantity)} units · {money.format(value)}</p>
          </li>
        );
      })}
    </ul>
  );
}

export function StockHealthBars({ summary }) {
  const items = [
    { label: "Healthy", count: summary.health.healthy, color: "bg-emerald-400" },
    { label: "Low stock", count: summary.health.low, color: "bg-amber-400" },
    { label: "Out of stock", count: summary.health.out, color: "bg-rose-400" },
  ];
  return (
    <dl className="mt-7 space-y-6">
      {items.map((item) => {
        const percent = summary.count > 0 ? item.count / summary.count * 100 : 0;
        return (
          <div key={item.label}>
            <div className="mb-2 flex justify-between gap-3 text-sm">
              <dt className="text-slate-200">{item.label}</dt>
              <dd className="tabular-nums text-slate-300">{number.format(item.count)} ({Math.round(percent)}%)</dd>
            </div>
            <div aria-hidden="true" className="h-3 overflow-hidden rounded-full bg-slate-800">
              <div className={`h-full rounded-full ${item.color}`} style={{ width: `${percent}%` }} />
            </div>
          </div>
        );
      })}
    </dl>
  );
}

function seriesPath(rows, field, x, y) {
  let started = false;
  return rows.map((row, index) => {
    if (row[field] === null) {
      started = false;
      return "";
    }
    const command = started ? "L" : "M";
    started = true;
    return `${command} ${x(index)} ${y(row[field])}`;
  }).join(" ");
}

export function DailyMovementChart({ page, days, now }) {
  const series = buildDailyMovements(page, days, now);
  const ticks = chartTicks(Math.max(0, ...series.rows.flatMap((row) => [row.added ?? 0, row.removed ?? 0])));
  const definitions = [
    { field: "added", label: "Units added", color: "#22d3ee" },
    { field: "removed", label: "Units removed", color: "#fb7185" },
  ];

  return (
    <>
      {series.count === 0 ? (
        <div role="status" className="flex min-h-[254px] items-center justify-center p-6 text-center text-sm leading-6 text-slate-400">
          {series.partial
            ? "No records from this period are present in the loaded history window."
            : "No stock changes have been recorded in this period."}
        </div>
      ) : (
        <ChartCanvas title="Daily recorded stock changes"
          description="Cyan shows added units, rose shows removed units. Gaps mean no day total is available from a partial history window. Exact values are below.">
          {(width, height) => {
            const left = 45;
            const right = width - 16;
            const top = 29;
            const bottom = height - 40;
            const x = (index) => left + index / Math.max(1, series.rows.length - 1) * (right - left);
            const y = (value) => bottom - value / ticks.at(-1) * (bottom - top);
            const labelCount = Math.min(7, series.rows.length);
            const labelIndices = new Set(Array.from({ length: labelCount }, (_, index) =>
              Math.round(index * (series.rows.length - 1) / Math.max(1, labelCount - 1))
            ));
            return (
              <>
                <Grid ticks={ticks} left={left} right={right} top={top} bottom={bottom} label="Recorded units" />
                {series.rows.map((row, index) => (
                  labelIndices.has(index)
                    ? <text key={row.key} x={x(index)} y={bottom + 23} fill="#9bb2c5" fontSize={11}
                        textAnchor={index === 0 ? "start" : index === series.rows.length - 1 ? "end" : "middle"}>
                        {shortDate.format(row.date)}
                      </text>
                    : null
                ))}
                {definitions.map((definition) => (
                  <g key={definition.field}>
                    <path d={seriesPath(series.rows, definition.field, x, y)} fill="none"
                      stroke={definition.color} strokeWidth={2.5} strokeLinejoin="round" />
                    {series.rows.map((row, index) => row[definition.field] === null ? null : (
                      <circle key={row.key} cx={x(index)} cy={y(row[definition.field])} r={days > 14 ? 2.5 : 4} fill={definition.color}>
                        <title>{shortDate.format(row.date)} · {definition.label}: {number.format(row[definition.field])}{series.partial ? " (loaded records only)" : ""}</title>
                      </circle>
                    ))}
                  </g>
                ))}
              </>
            );
          }}
        </ChartCanvas>
      )}

      <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs">
        {definitions.map((definition) => (
          <span key={definition.field} className="flex items-center gap-2 text-slate-300">
            <span aria-hidden="true" className="h-0.5 w-5" style={{ backgroundColor: definition.color }} />
            {definition.label}
          </span>
        ))}
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-400">
        {series.count} loaded records in these {days} calendar days · device timezone.
        {series.partial && " Older history is excluded; daily totals may be partial. Unobserved days are shown as gaps."}
      </p>
      <details className={detailsClass}>
        <summary className="cursor-pointer rounded text-cyan-300">View daily values</summary>
        <table className={tableClass}>
          <thead><tr><th scope="col" className="py-2">Date</th><th scope="col" className="py-2 text-right">Added</th><th scope="col" className="py-2 text-right">Removed</th></tr></thead>
          <tbody>
            {series.rows.map((row) => (
              <tr key={row.key}>
                <th scope="row" className="py-1.5 font-normal">{shortDate.format(row.date)}</th>
                <td className="py-1.5 text-right">{row.added === null ? "Unknown" : number.format(row.added)}</td>
                <td className="py-1.5 text-right">{row.removed === null ? "Unknown" : number.format(row.removed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
