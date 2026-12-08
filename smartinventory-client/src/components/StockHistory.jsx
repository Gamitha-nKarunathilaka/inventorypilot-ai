import { inventoryUrl } from "../lib/serviceUrls.js";
import { useEffect, useState } from "react";
import { Icon } from "./Sidebar.jsx";

const PAGE_SIZE = 25;
const numberFormat = new Intl.NumberFormat("en-GB");
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});

const movementLabels = {
  StockIn: "Stock in",
  StockOut: "Stock out",
  Adjustment: "Adjustment",
};

const sourceStyles = {
  Manual: "bg-slate-700/60 text-slate-200",
  Jarvis: "bg-cyan-500/15 text-cyan-200",
  Import: "bg-violet-500/15 text-violet-200",
};

const buttonStyle =
  "rounded-lg border border-cyan-800/70 px-4 py-2 text-sm font-medium text-cyan-200 hover:bg-cyan-500/10 disabled:cursor-not-allowed disabled:opacity-50";

async function readHistory(beforeId, productId, signal) {
  const query = new URLSearchParams({ take: String(PAGE_SIZE) });

  if (productId !== null) {
    query.set("productId", String(productId));
  }

  if (beforeId !== null) {
    query.set("beforeId", String(beforeId));
  }

  const response = await fetch(inventoryUrl(`/stock-movements?${query}`), {
    signal,
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(
        "Stock history was not found (HTTP 404). Check the Inventory API URL and its stock history route.",
      );
    }

    throw new Error(
      `Could not load stock history (HTTP ${response.status}). Check the Inventory API terminal and try again.`,
    );
  }

  const page = await response.json();

  if (
    !page ||
    !Array.isArray(page.items) ||
    typeof page.hasMore !== "boolean" ||
    !page.items.every(
      (item) =>
        item &&
        Number.isSafeInteger(item.id) &&
        typeof item.productName === "string" &&
        typeof item.productSku === "string" &&
        Number.isInteger(item.quantityBefore) &&
        Number.isInteger(item.quantityChange) &&
        Number.isInteger(item.quantityAfter) &&
        typeof item.createdAtUtc === "string" &&
        Number.isFinite(Date.parse(item.createdAtUtc)),
    ) ||
    (page.hasMore &&
      (!Number.isSafeInteger(page.nextBeforeId) ||
        page.nextBeforeId <= 0 ||
        page.nextBeforeId !== page.items.at(-1)?.id ||
        (beforeId !== null && page.nextBeforeId >= beforeId)))
  ) {
    throw new Error("The Inventory API returned an unexpected history response.");
  }

  return page;
}

export default function StockHistory({
  product = null,
  onOpenInventory,
  onShowAllHistory,
}) {
  // Reset loaded rows and pagination when the selected product changes.
  return (
    <StockHistoryTable
      key={product?.id ?? "all"}
      product={product}
      onOpenInventory={onOpenInventory}
      onShowAllHistory={onShowAllHistory}
    />
  );
}

function StockHistoryTable({ product, onOpenInventory, onShowAllHistory }) {
  const productId = product?.id ?? null;
  const [records, setRecords] = useState([]);
  const [nextBeforeId, setNextBeforeId] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [request, setRequest] = useState({ beforeId: null, version: 0 });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const page = await readHistory(
          request.beforeId,
          productId,
          controller.signal,
        );

        if (controller.signal.aborted) {
          return;
        }

        setRecords((previous) => {
          if (request.beforeId === null) {
            return page.items;
          }

          const existingIds = new Set(previous.map((item) => item.id));

          return [
            ...previous,
            ...page.items.filter((item) => !existingIds.has(item.id)),
          ];
        });

        setHasMore(page.hasMore);
        setNextBeforeId(page.nextBeforeId ?? null);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Could not load stock history.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    load();

    return () => controller.abort();
  }, [request, productId]);

  function loadPage(beforeId) {
    setLoading(true);
    setError("");
    setRequest((previous) => ({
      beforeId,
      version: previous.version + 1,
    }));
  }

  return (
    <section
      aria-labelledby="stock-history-heading"
      className="min-w-0 overflow-hidden rounded-2xl border border-cyan-900/60 bg-[#051723]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-cyan-900/40 p-5 sm:p-6">
        <div>
          <h2
            id="stock-history-heading"
            className="flex items-center gap-2 text-xl font-semibold text-white"
          >
            <Icon name="history" size={24} className="h-6 w-6 text-cyan-300" />
            Stock movement history
          </h2>

          <p className="mt-2 text-sm leading-6 text-slate-400">
            Quantity changes from Manual, Jarvis and Import actions. Newest first.
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            Times use your device&apos;s timezone.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadPage(null)}
          disabled={loading}
          className={buttonStyle}
        >
          Refresh
        </button>
      </div>

      {product && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cyan-900/40 bg-cyan-500/5 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-medium text-cyan-300">Showing history for</p>
            <p className="mt-1 break-words font-semibold text-white">{product.name}</p>
            <p className="mt-1 break-words text-sm text-slate-400">SKU: {product.sku}</p>
          </div>

          {onShowAllHistory && (
            <button type="button" onClick={onShowAllHistory} className={buttonStyle}>
              All history
            </button>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="m-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-800/60 bg-red-950/40 p-4 text-sm text-red-200"
        >
          <p className="min-w-0 flex-1">{error}</p>
          <button
            type="button"
            onClick={() => loadPage(request.beforeId)}
            className={buttonStyle}
          >
            Retry
          </button>
        </div>
      )}

      {records.length > 0 && (
        <div
          role="region"
          aria-label="Stock movement table; scroll horizontally for more columns"
          tabIndex={0}
          aria-busy={loading}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          <table className="w-full min-w-[1080px] text-left text-sm">
            <caption className="sr-only">
              Stock quantities before and after each recorded change.
            </caption>
            <thead className="bg-[#092130] text-xs text-slate-300">
              <tr>
                {[
                  "Date / time",
                  "Product / SKU",
                  "Movement",
                  "Before",
                  "Change",
                  "After",
                  "Source",
                  "Reason",
                ].map((heading) => (
                  <th key={heading} scope="col" className="px-5 py-4 font-semibold">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-cyan-900/30">
              {records.map((item) => (
                <tr key={item.id} className="align-top hover:bg-cyan-950/20">
                  <td className="whitespace-nowrap px-5 py-4 text-slate-300">
                    <time dateTime={item.createdAtUtc}>
                      {dateFormat.format(new Date(item.createdAtUtc))}
                    </time>
                    <p className="mt-1 text-xs text-slate-500">#{item.id}</p>
                  </td>
                  <th scope="row" className="max-w-64 px-5 py-4 font-medium">
                    <p className="break-words text-white">{item.productName}</p>
                    <p className="mt-1 break-words text-xs font-normal text-slate-400">
                      {item.productSku}
                    </p>
                    {item.productId === null && (
                      <span className="mt-2 inline-block text-xs text-amber-200">
                        Product deleted
                      </span>
                    )}
                  </th>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-300">
                    {movementLabels[item.type] ?? item.type}
                  </td>
                  <td className="px-5 py-4 tabular-nums text-slate-300">
                    {numberFormat.format(item.quantityBefore)}
                  </td>
                  <td
                    className={`px-5 py-4 font-semibold tabular-nums ${
                      item.quantityChange > 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {item.quantityChange > 0 ? "+" : ""}
                    {numberFormat.format(item.quantityChange)}
                  </td>
                  <td className="px-5 py-4 font-semibold tabular-nums text-white">
                    {numberFormat.format(item.quantityAfter)}
                  </td>
                  <td className="px-5 py-4">
                    <span
                      className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${
                        sourceStyles[item.source] ?? sourceStyles.Manual
                      }`}
                    >
                      {item.source}
                    </span>
                  </td>
                  <td className="min-w-60 max-w-80 break-words px-5 py-4 leading-6 text-slate-400">
                    {item.reason || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && records.length === 0 && (
        <div className="px-6 py-14 text-center">
          <Icon name="history" size={40} className="mx-auto h-10 w-10 text-cyan-400" />
          <h3 className="mt-4 font-semibold text-white">
            {product ? "No stock movements for this product" : "No stock movements yet"}
          </h3>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-400">
            {product
              ? "No quantity changes have been recorded for this product since stock recording was enabled."
              : "History starts when stock recording is enabled. Add a product with stock or change a product's quantity to create the first record."}
          </p>
          <button type="button" onClick={onOpenInventory} className={`mt-5 ${buttonStyle}`}>
            Open inventory
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-cyan-900/40 px-5 py-4">
        <p role="status" className="text-sm text-slate-400">
          {loading
            ? request.beforeId === null
              ? "Loading latest history..."
              : "Loading older records..."
            : `${numberFormat.format(records.length)} records loaded`}
          {!loading && !error && records.length > 0 && !hasMore && (
            <span className="ml-2 text-slate-500">· End of history</span>
          )}
        </p>

        {hasMore && !error && (
          <button
            type="button"
            onClick={() => loadPage(nextBeforeId)}
            disabled={loading}
            className={buttonStyle}
          >
            Load older records
          </button>
        )}
      </div>

      <p className="border-t border-cyan-900/30 px-5 py-4 text-xs leading-5 text-slate-400">
        Earlier stock is not backfilled. Price-only edits and other actions that
        leave the quantity unchanged do not create a stock movement.
      </p>
    </section>
  );
}
