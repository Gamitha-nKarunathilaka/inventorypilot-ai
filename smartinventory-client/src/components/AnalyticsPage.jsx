import { inventoryUrl } from "../lib/serviceUrls.js";
import {
  useEffect,
  useMemo,
  useState,
} from "react";

import { Icon } from "./Sidebar.jsx";
import GeminiLivePanel from "./GeminiLivePanel.jsx";

import {
  buildAnalyticsContext,
} from "../lib/analyticsContext.js";

import {
  CategoryBars,
  DailyMovementChart,
  StockHealthBars,
  StockValueBars,
  ValueShareDonut,
} from "./AnalyticsCharts.jsx";

import {
  MOVEMENT_LIMIT,
  buildInventorySummary,
  buildMovementSummary,
  categoryName,
  stockStatus,
  validateMovementPage,
  validateProducts,
} from "../lib/inventoryAnalytics.js";

const number = new Intl.NumberFormat("en-GB");

const money = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  currencyDisplay: "code",
  maximumFractionDigits: 2,
});

const compactMoney = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  currencyDisplay: "code",
  notation: "compact",
  maximumFractionDigits: 2,
});

const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});

const panelClass =
  "min-w-0 rounded-2xl border border-cyan-900/60 bg-gradient-to-br from-[#071c2a] to-[#04131e] p-5";

const buttonClass =
  "rounded-lg border border-cyan-800/70 px-4 py-2 text-sm font-medium text-cyan-200 hover:bg-cyan-500/10 disabled:cursor-not-allowed disabled:opacity-50";

const selectClass =
  "max-w-full rounded-lg border border-cyan-900/70 bg-[#03121e] px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-400 disabled:opacity-50";

function useAnalyticsData(url, validate, reloadKey) {
  const [state, setState] = useState({
    status: "loading",
    data: null,
    error: "",
    updatedAt: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const timeout = setTimeout(
      () => controller.abort(),
      15000
    );

    async function load() {
      setState((previous) => ({
        ...previous,
        status: "loading",
        error: "",
      }));

      try {
        const response = await fetch(url, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error(
            `Could not load data (HTTP ${response.status}). Check the Inventory API and retry.`
          );
        }

        const data = validate(await response.json());

        if (active) {
          setState({
            status: "ready",
            data,
            error: "",
            updatedAt: new Date(),
          });
        }
      } catch (error) {
        if (active) {
          setState((previous) => ({
            ...previous,
            status: "error",
            error: controller.signal.aborted
              ? "The Inventory API took too long to respond. Please retry."
              : error instanceof Error
                ? error.message
                : "Could not load analytics.",
          }));
        }
      } finally {
        clearTimeout(timeout);
      }
    }

    load();

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [url, validate, reloadKey]);

  return state;
}

function DataState({ state, label, onRetry }) {
  if (state.status === "loading") {
    return (
      <p
        role="status"
        className="py-12 text-center text-sm text-slate-400"
      >
        Loading {label}...
      </p>
    );
  }

  return (
    <div
      role="alert"
      className="rounded-xl border border-red-800/50 bg-red-950/30 p-4 text-sm text-red-200"
    >
      <p className="font-semibold">
        {label} unavailable
      </p>

      <p className="mt-2 leading-6">
        {state.error}
      </p>

      <button
        type="button"
        onClick={onRetry}
        className={`mt-3 ${buttonClass}`}
      >
        Retry
      </button>
    </div>
  );
}

function StatCard({
  title,
  value,
  detail,
  icon,
  tone = "text-cyan-300",
  fullValue,
}) {
  return (
    <div className={panelClass}>
      <dt className="flex items-center justify-between gap-3 text-sm text-slate-400">
        {title}

        <Icon
          name={icon}
          size={22}
          className={tone}
        />
      </dt>

      <dd
        className={`mt-4 break-words text-3xl font-semibold tabular-nums ${tone}`}
        title={fullValue}
      >
        {value}
      </dd>

      <p className="mt-2 text-xs leading-5 text-slate-400">
        {detail}
      </p>
    </div>
  );
}

function PriorityStock({
  products,
  onOpenInventory,
  onViewHistory,
}) {
  return (
    <section
      className="mt-5 min-w-0"
      aria-labelledby="analytics-priority-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3
          id="analytics-priority-title"
          className="font-semibold text-white"
        >
          Needs attention
        </h3>

        <button
          type="button"
          onClick={onOpenInventory}
          className="rounded text-xs text-cyan-300 hover:text-white"
        >
          View inventory
        </button>
      </div>

      {products.length === 0 ? (
        <p className="py-12 text-center text-sm leading-6 text-emerald-300">
          All products in this selection are above
          their reorder levels.
        </p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-cyan-900/30">
            {products.slice(0, 5).map((product) => (
              <li
                key={product.id}
                className="flex items-start justify-between gap-4 py-4"
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      onViewHistory(product)
                    }
                    aria-label={`View history for ${product.name} (${product.sku})`}
                    className="rounded text-left text-sm font-medium break-words text-slate-100 hover:text-cyan-200"
                  >
                    {product.name}
                  </button>

                  <p className="mt-1 break-words text-xs text-slate-400">
                    {product.sku}
                  </p>

                  <p className="mt-2 text-xs text-slate-400">
                    Reorder level:{" "}
                    {number.format(product.reorderLevel)}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="text-lg font-semibold tabular-nums text-white">
                    {number.format(product.quantity)}
                  </p>

                  <p
                    className={`mt-1 text-xs ${
                      product.quantity === 0
                        ? "text-rose-300"
                        : "text-amber-300"
                    }`}
                  >
                    {stockStatus(product)}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          <p className="mt-3 text-xs text-slate-400">
            Showing {Math.min(5, products.length)} of{" "}
            {number.format(products.length)} products
            needing attention.
          </p>
        </>
      )}
    </section>
  );
}

function RecentActivity({
  state,
  onRetry,
  onOpenHistory,
}) {
  const ready = state.status === "ready";

  const summary = ready
    ? buildMovementSummary(state.data)
    : null;

  const sourceColors = {
    Manual: "bg-slate-400",
    Jarvis: "bg-cyan-400",
    Import: "bg-violet-400",
    Other: "bg-amber-400",
  };

  return (
    <section
      className={panelClass}
      aria-labelledby="analytics-activity-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="analytics-activity-title"
            className="text-lg font-semibold text-white"
          >
            Recent stock activity
          </h2>

          <p className="mt-2 text-sm text-slate-400">
            All products · latest {MOVEMENT_LIMIT}{" "}
            recorded movements, or fewer when less
            history is available.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenHistory}
          className={buttonClass}
        >
          View history
        </button>
      </div>

      {!ready ? (
        <div className="mt-5">
          <DataState
            state={state}
            label="Stock activity"
            onRetry={onRetry}
          />
        </div>
      ) : summary.count === 0 ? (
        <p className="py-10 text-center text-sm leading-6 text-slate-400">
          No stock movements have been recorded yet.
          Activity appears after a quantity change is
          saved.
        </p>
      ) : (
        <>
          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <div>
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    label: "Movements",
                    value: number.format(summary.count),
                    color: "text-white",
                  },
                  {
                    label: "Units added",
                    value:
                      `${summary.added > 0 ? "+" : ""}` +
                      number.format(summary.added),
                    color: "text-emerald-300",
                  },
                  {
                    label: "Units removed",
                    value:
                      `${summary.removed > 0 ? "−" : ""}` +
                      number.format(summary.removed),
                    color: "text-rose-300",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-cyan-900/40 bg-[#03121e] p-4"
                  >
                    <dt className="text-xs text-slate-400">
                      {item.label}
                    </dt>

                    <dd
                      className={`mt-3 break-words text-2xl font-semibold tabular-nums ${item.color}`}
                    >
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>

              <p className="mt-4 text-sm text-slate-300">
                Net change in these records:{" "}
                {summary.net > 0 ? "+" : ""}
                {number.format(summary.net)} units.
              </p>

              <p className="mt-2 text-xs leading-5 text-slate-400">
                Includes opening stock, quantity
                adjustments and stock removed on product
                deletion.
              </p>
            </div>

            <div>
              <h3 className="text-sm font-medium text-slate-200">
                Movements by source
              </h3>

              <ul className="mt-4 space-y-4">
                {summary.sources.map((source) => (
                  <li key={source.name}>
                    <div className="mb-2 flex justify-between gap-3 text-sm">
                      <span className="text-slate-300">
                        {source.name}
                      </span>

                      <span className="tabular-nums text-slate-200">
                        {source.count}{" "}
                        <span className="text-slate-400">
                          (
                          {(
                            (source.count /
                              summary.count) *
                            100
                          ).toFixed(1)}
                          %)
                        </span>
                      </span>
                    </div>

                    <div
                      aria-hidden="true"
                      className="h-2 overflow-hidden rounded-full bg-slate-800"
                    >
                      <div
                        className={`h-full rounded-full ${
                          sourceColors[source.name]
                        }`}
                        style={{
                          width: `${
                            (source.count /
                              summary.count) *
                            100
                          }%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-6 border-t border-cyan-900/40 pt-4 text-xs leading-5 text-slate-400">
            <p>
              Records from{" "}
              {dateTime.format(summary.oldest)} to{" "}
              {dateTime.format(summary.newest)}.
              Times use your device&apos;s timezone.
            </p>

            <p className="mt-1">
              {summary.hasMore
                ? `Based on the latest ${summary.count} movements only. Older records are available in History.`
                : "All currently recorded movements are included. Recording began when stock history was enabled."}
            </p>
          </div>
        </>
      )}
    </section>
  );
}

function DailyActivityPanel({
  state,
  onRetry,
  days,
  onDaysChange,
}) {
  return (
    <section
      className={panelClass}
      aria-labelledby="analytics-daily-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="analytics-daily-title"
          className="text-lg font-semibold text-white"
        >
          Daily stock changes
        </h2>

        <select
          aria-label="Stock movement period"
          className={selectClass}
          value={days}
          onChange={(event) =>
            onDaysChange(Number(event.target.value))
          }
        >
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </div>

      <p className="mt-2 text-xs leading-5 text-slate-400">
        All products · latest {MOVEMENT_LIMIT} history
        records at most.
      </p>

      {state.status !== "ready" ? (
        <DataState
          state={state}
          label="Stock movements"
          onRetry={onRetry}
        />
      ) : (
        <>
          {state.data.hasMore && (
            <span className="mt-3 inline-block rounded-full bg-amber-500/10 px-3 py-1 text-[11px] text-amber-200">
              Partial history window
            </span>
          )}

          <DailyMovementChart
            page={state.data}
            days={days}
            now={state.updatedAt}
          />

          <p className="mt-2 text-[11px] leading-5 text-slate-500">
            Includes opening stock, quantity adjustments
            and stock removed on deletion.
          </p>
        </>
      )}
    </section>
  );
}

export default function AnalyticsPage({
  onOpenInventory,
  onOpenHistory,
  onViewHistory,
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const [category, setCategory] = useState("");
  const [metric, setMetric] = useState("units");
  const [days, setDays] = useState(7);

  const products = useAnalyticsData(
    inventoryUrl("/products"),
    validateProducts,
    reloadKey
  );

  const movements = useAnalyticsData(
    inventoryUrl(`/stock-movements?take=${MOVEMENT_LIMIT}`),
    validateMovementPage,
    reloadKey
  );

  const ready = products.status === "ready";

  const loading =
    products.status === "loading" ||
    movements.status === "loading";

  const categories = [
    ...new Set(
      (products.data ?? []).map(categoryName)
    ),
  ].sort((a, b) => a.localeCompare(b));

  const selectedCategory = categories.includes(category)
    ? category
    : "";

  const summary = buildInventorySummary(
    products.data ?? [],
    selectedCategory
  );

  function refresh() {
    setReloadKey((previous) => previous + 1);
  }

  const analyticsContext = useMemo(
    () =>
      buildAnalyticsContext({
        products,
        movements,
        category: selectedCategory,
        metric,
        days,
      }),
    [
      products,
      movements,
      selectedCategory,
      metric,
      days,
    ]
  );

  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Inventory Analytics
          </h1>

          <p className="mt-2 text-sm leading-6 text-slate-300">
            Stock levels, value and recent movements.
          </p>

          <p
            role="status"
            className="mt-2 text-xs text-slate-400"
          >
            {loading
              ? "Refreshing analytics..."
              : ready
                ? `Stock snapshot updated ${dateTime.format(
                    products.updatedAt
                  )}`
                : "Stock snapshot unavailable"}
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <label className="min-w-0 text-sm text-slate-300">
            <span className="sr-only">
              Current stock category
            </span>

            <select
              value={selectedCategory}
              disabled={!ready}
              className={selectClass}
              onChange={(event) =>
                setCategory(event.target.value)
              }
            >
              <option value="">
                All categories
              </option>

              {categories.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={loading}
            onClick={refresh}
            className={buttonClass}
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>

          <a
            href="#analytics-assistant"
            className={`${buttonClass} bg-cyan-500/10`}
          >
            Ask Jarvis ↗
          </a>
        </div>
      </header>

      <p className="text-xs text-slate-400">
        Category filters current stock. Movement charts
        cover all products.
      </p>

      <div className="grid min-w-0 items-start gap-5 min-[1700px]:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          {!ready ? (
            <div className={panelClass}>
              <DataState
                state={products}
                label="Inventory"
                onRetry={refresh}
              />
            </div>
          ) : (
            <dl
              aria-label="Current inventory metrics"
              className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              <StatCard
                title="Products"
                value={number.format(summary.count)}
                detail={`Across ${summary.categories.length} categories`}
                icon="box"
              />

              <StatCard
                title="Units on hand"
                value={number.format(summary.units)}
                detail="Available inventory"
                icon="chart"
              />

              <StatCard
                title="Stock value"
                value={compactMoney.format(summary.value)}
                fullValue={money.format(summary.value)}
                detail="At current product prices"
                icon="box"
              />

              <StatCard
                title="Needs attention"
                value={number.format(summary.attention)}
                detail={`${summary.health.low} low stock · ${summary.health.out} out of stock`}
                icon="warning"
                tone="text-amber-300"
              />
            </dl>
          )}

          <div className="grid items-start gap-5 xl:grid-cols-2">
            <section
              className={panelClass}
              aria-labelledby="analytics-category-title"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  id="analytics-category-title"
                  className="text-lg font-semibold text-white"
                >
                  Stock by category
                </h2>

                <select
                  aria-label="Category chart measure"
                  className={selectClass}
                  value={metric}
                  onChange={(event) =>
                    setMetric(event.target.value)
                  }
                >
                  <option value="units">
                    Units
                  </option>
                  <option value="value">
                    Value (LKR)
                  </option>
                </select>
              </div>

              <p className="mt-2 text-xs leading-5 text-slate-400">
                Current stock ·{" "}
                {selectedCategory || "all categories"}.
              </p>

              {!ready ? (
                <DataState
                  state={products}
                  label="Category data"
                  onRetry={refresh}
                />
              ) : summary.count === 0 ? (
                <div className="py-16 text-center text-sm text-slate-400">
                  <p>
                    Add your first product to see stock
                    charts.
                  </p>

                  <button
                    type="button"
                    onClick={onOpenInventory}
                    className={`mt-4 ${buttonClass}`}
                  >
                    Open inventory
                  </button>
                </div>
              ) : (
                <CategoryBars
                  categories={summary.categories}
                  metric={metric}
                />
              )}

              {ready &&
                summary.categories.length > 6 && (
                  <p className="mt-3 text-xs text-slate-400">
                    Top five categories; the remaining
                    categories are combined.
                  </p>
                )}
            </section>

            <DailyActivityPanel
              state={movements}
              onRetry={refresh}
              days={days}
              onDaysChange={setDays}
            />
          </div>

          {ready && summary.count > 0 && (
            <>
              <div className="grid gap-5 xl:grid-cols-2 2xl:grid-cols-3">
                <section
                  className={panelClass}
                  aria-labelledby="analytics-value-share-title"
                >
                  <h2
                    id="analytics-value-share-title"
                    className="text-lg font-semibold text-white"
                  >
                    Inventory value share
                  </h2>

                  <p className="mt-2 text-xs text-slate-400">
                    By category · quantity × current
                    price.
                  </p>

                  <ValueShareDonut
                    categories={summary.categories}
                    total={summary.value}
                  />
                </section>

                <section
                  className={panelClass}
                  aria-labelledby="analytics-top-title"
                >
                  <h2
                    id="analytics-top-title"
                    className="text-lg font-semibold text-white"
                  >
                    Highest stock value
                  </h2>

                  <p className="mt-2 text-xs text-slate-400">
                    Top five products · select a name to
                    view history.
                  </p>

                  <StockValueBars
                    products={summary.topProducts}
                    onViewHistory={onViewHistory}
                  />
                </section>

                <section
                  className={panelClass}
                  aria-labelledby="analytics-health-title"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2
                      id="analytics-health-title"
                      className="text-lg font-semibold text-white"
                    >
                      Stock health
                    </h2>

                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                      {Math.round(
                        (summary.health.healthy /
                          summary.count) *
                          100
                      )}
                      % healthy
                    </span>
                  </div>

                  <StockHealthBars summary={summary} />

                  <p className="mt-5 text-xs leading-5 text-slate-400">
                    Zero-stock products are counted
                    separately from low stock.
                  </p>
                </section>
              </div>

              <details className={panelClass}>
                <summary className="cursor-pointer rounded text-sm font-medium text-slate-200">
                  Products needing attention (
                  {summary.attention})
                </summary>

                <PriorityStock
                  products={summary.priorityProducts}
                  onOpenInventory={onOpenInventory}
                  onViewHistory={onViewHistory}
                />
              </details>
            </>
          )}

          <details>
            <summary className="cursor-pointer rounded py-2 text-sm text-cyan-300">
              More activity details · sources and totals
            </summary>

            <div className="mt-3">
              <RecentActivity
                state={movements}
                onRetry={refresh}
                onOpenHistory={onOpenHistory}
              />
            </div>
          </details>

          <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <p>
              Current product data and recorded stock
              movements.
            </p>

            <button
              type="button"
              onClick={onOpenHistory}
              className="rounded text-sm font-medium text-cyan-300 hover:text-white"
            >
              View stock history →
            </button>
          </footer>
        </div>

        <aside
          id="analytics-assistant"
          tabIndex={-1}
          aria-label="Jarvis analytics analyst"
          className="min-w-0 scroll-mt-6 rounded-2xl focus-visible:outline-2 focus-visible:outline-cyan-300 min-[1700px]:sticky min-[1700px]:top-6"
        >
          <GeminiLivePanel
            mode="analytics"
            analyticsContext={analyticsContext}
            startDisabled={loading}
            intro="Ask what a chart means, what needs attention, or what to do next. Jarvis uses this page's data and explains the limits of any recommendation."
          />
        </aside>
      </div>
    </div>
  );
}