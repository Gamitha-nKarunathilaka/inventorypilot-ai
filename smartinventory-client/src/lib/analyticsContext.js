import {
  MOVEMENT_LIMIT,
  buildDailyMovements,
  buildInventorySummary,
  buildMovementSummary,
  categoryChartRows,
} from "./inventoryAnalytics.js";

function productSnapshot(product) {
  return {
    id: product.id,
    name: product.name.slice(0, 300),
    sku: product.sku.slice(0, 300),
    quantity: product.quantity,
    reorder_level: product.reorderLevel,
    stock_value: product.price * product.quantity,
  };
}

function categorySnapshot(row, total) {
  return {
    name: row.name.slice(0, 300),
    products: row.products,
    units: row.units,
    value: row.value,
    is_other: Boolean(row.isOther),
    value_percent:
      total > 0
        ? Math.min(100, (row.value / total) * 100)
        : 0,
  };
}

function timestamp(value) {
  return value === null
    ? null
    : new Date(value).toISOString();
}

export function buildAnalyticsContext({
  products,
  movements,
  category = "",
  metric = "units",
  days = 7,
  timezone =
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    "UTC",
}) {
  let stockData = null;
  let movementData = null;

  if (products.status === "ready") {
    const summary = buildInventorySummary(
      products.data,
      category
    );

    stockData = {
      product_count: summary.count,
      units: summary.units,
      value: summary.value,
      category_count: summary.categories.length,
      attention: summary.attention,

      health: Object.entries(summary.health).map(
        ([name, count]) => ({
          name,
          count,
          percent:
            summary.count > 0
              ? (count / summary.count) * 100
              : 0,
        })
      ),

      category_bars: categoryChartRows(
        summary.categories,
        metric
      ).map((row) =>
        categorySnapshot(row, summary.value)
      ),

      value_shares: categoryChartRows(
        summary.categories,
        "value"
      ).map((row) =>
        categorySnapshot(row, summary.value)
      ),

      top_products:
        summary.topProducts.map(productSnapshot),

      priority_products: summary.priorityProducts
        .slice(0, 5)
        .map(productSnapshot),

      priority_total: summary.priorityProducts.length,
    };
  }

  if (movements.status === "ready") {
    const summary = buildMovementSummary(
      movements.data
    );

    const daily = buildDailyMovements(
      movements.data,
      days,
      movements.updatedAt
    );

    movementData = {
      record_limit: MOVEMENT_LIMIT,
      count: summary.count,
      added: summary.added,
      removed: summary.removed,
      net: summary.net,
      has_more: summary.hasMore,
      oldest: timestamp(summary.oldest),
      newest: timestamp(summary.newest),
      sources: summary.sources,

      daily: daily.rows.map((row) => ({
        day: row.key,
        added: row.added,
        removed: row.removed,
        records: row.count,
      })),

      period_records: daily.count,
      period_added: daily.added,
      period_removed: daily.removed,
      period_start: daily.start.toISOString(),
      period_end_exclusive: daily.end.toISOString(),
    };
  }

  return {
    version: 1,
    category: category.slice(0, 300),
    metric,
    days,
    timezone,

    stock: {
      status: products.status,
      updated_at: stockData
        ? timestamp(products.updatedAt)
        : null,
      data: stockData,
    },

    movements: {
      status: movements.status,
      updated_at: movementData
        ? timestamp(movements.updatedAt)
        : null,
      data: movementData,
    },
  };
}