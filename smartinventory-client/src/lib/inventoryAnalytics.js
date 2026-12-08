export const MOVEMENT_LIMIT = 100;

export function categoryName(product) {
  return product.category.trim() || "Uncategorized";
}

export function stockStatus(product) {
  if (product.quantity === 0) {
    return "Out of stock";
  }

  if (product.quantity <= product.reorderLevel) {
    return "Low stock";
  }

  return "Healthy";
}

export function validateProducts(data) {
  const valid =
    Array.isArray(data) &&
    data.every(
      (product) =>
        product &&
        Number.isSafeInteger(product.id) &&
        product.id > 0 &&
        typeof product.name === "string" &&
        typeof product.sku === "string" &&
        typeof product.category === "string" &&
        Number.isFinite(product.price) &&
        product.price >= 0 &&
        Number.isSafeInteger(product.quantity) &&
        product.quantity >= 0 &&
        Number.isSafeInteger(product.reorderLevel) &&
        product.reorderLevel >= 0
    );

  if (
    !valid ||
    new Set(data.map((product) => product.id)).size !== data.length
  ) {
    throw new Error(
      "The products API returned invalid analytics data."
    );
  }

  const units = data.reduce(
    (sum, product) => sum + product.quantity,
    0
  );

  const value = data.reduce(
    (sum, product) => sum + product.price * product.quantity,
    0
  );

  if (
    !Number.isSafeInteger(units) ||
    !Number.isFinite(value)
  ) {
    throw new Error(
      "Inventory totals exceed the supported numeric range."
    );
  }

  return data;
}

export function validateMovementPage(data) {
  const valid =
    data &&
    Array.isArray(data.items) &&
    data.items.length <= MOVEMENT_LIMIT &&
    typeof data.hasMore === "boolean" &&
    data.items.every(
      (item) =>
        item &&
        Number.isSafeInteger(item.id) &&
        item.id > 0 &&
        Number.isSafeInteger(item.quantityBefore) &&
        item.quantityBefore >= 0 &&
        Number.isSafeInteger(item.quantityAfter) &&
        item.quantityAfter >= 0 &&
        Number.isSafeInteger(item.quantityChange) &&
        item.quantityChange !== 0 &&
        item.quantityAfter - item.quantityBefore ===
          item.quantityChange &&
        typeof item.source === "string" &&
        typeof item.createdAtUtc === "string" &&
        Number.isFinite(Date.parse(item.createdAtUtc))
    );

  if (
    !valid ||
    new Set(data.items.map((item) => item.id)).size !==
      data.items.length ||
    (data.hasMore && data.items.length === 0)
  ) {
    throw new Error(
      "The history API returned invalid analytics data."
    );
  }

  const absoluteChange = data.items.reduce(
    (sum, item) => sum + Math.abs(item.quantityChange),
    0
  );

  if (!Number.isSafeInteger(absoluteChange)) {
    throw new Error(
      "Movement totals exceed the supported numeric range."
    );
  }

  return data;
}

export function buildInventorySummary(products, category = "") {
  const selected = category
    ? products.filter(
        (product) => categoryName(product) === category
      )
    : products;

  const groups = new Map();

  const health = {
    healthy: 0,
    low: 0,
    out: 0,
  };

  let units = 0;
  let value = 0;

  for (const product of selected) {
    const stockValue = product.price * product.quantity;
    const name = categoryName(product);

    const group = groups.get(name) ?? {
      name,
      products: 0,
      units: 0,
      value: 0,
    };

    group.products += 1;
    group.units += product.quantity;
    group.value += stockValue;

    groups.set(name, group);

    units += product.quantity;
    value += stockValue;

    if (product.quantity === 0) {
      health.out += 1;
    } else if (product.quantity <= product.reorderLevel) {
      health.low += 1;
    } else {
      health.healthy += 1;
    }
  }

  const topProducts = [...selected]
    .sort(
      (a, b) =>
        b.price * b.quantity - a.price * a.quantity ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 5);

  const priorityProducts = selected
    .filter(
      (product) => product.quantity <= product.reorderLevel
    )
    .sort(
      (a, b) =>
        a.quantity - b.quantity ||
        a.name.localeCompare(b.name)
    );

  return {
    count: selected.length,
    units,
    value,
    health,
    attention: health.low + health.out,
    categories: [...groups.values()],
    topProducts,
    priorityProducts,
  };
}

export function categoryChartRows(categories, metric = "value") {
  const field = metric === "units" ? "units" : "value";

  const sorted = [...categories].sort(
    (a, b) =>
      b[field] - a[field] ||
      a.name.localeCompare(b.name)
  );

  if (sorted.length <= 6) {
    return sorted;
  }

  const other = sorted.slice(5).reduce(
    (sum, item) => ({
      ...sum,
      products: sum.products + item.products,
      units: sum.units + item.units,
      value: sum.value + item.value,
    }),
    {
      name: "Other categories",
      isOther: true,
      products: 0,
      units: 0,
      value: 0,
    }
  );

  return [...sorted.slice(0, 5), other];
}

export function buildMovementSummary(page) {
  const counts = {
    Manual: 0,
    Jarvis: 0,
    Import: 0,
  };

  let added = 0;
  let removed = 0;
  let oldest = null;
  let newest = null;

  for (const item of page.items) {
    if (item.quantityChange > 0) {
      added += item.quantityChange;
    } else {
      removed -= item.quantityChange;
    }

    const source = ["Manual", "Jarvis", "Import"].includes(
      item.source
    )
      ? item.source
      : "Other";

    counts[source] = (counts[source] ?? 0) + 1;

    const timestamp = Date.parse(item.createdAtUtc);

    oldest =
      oldest === null
        ? timestamp
        : Math.min(oldest, timestamp);

    newest =
      newest === null
        ? timestamp
        : Math.max(newest, timestamp);
  }

  return {
    count: page.items.length,
    added,
    removed,
    net: added - removed,
    sources: Object.entries(counts).map(([name, count]) => ({
      name,
      count,
    })),
    hasMore: page.hasMore,
    oldest,
    newest,
  };
}

function localDayKey(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function buildDailyMovements(
  page,
  days = 7,
  now = new Date()
) {
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 31 ||
    !Number.isFinite(now.getTime())
  ) {
    throw new Error(
      "Choose a valid period of 1 to 31 days."
    );
  }

  const end = new Date(now);

  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + 1);

  const start = new Date(end);

  start.setDate(start.getDate() - days);

  const rows = Array.from({ length: days }, (_, index) => {
    const date = new Date(start);

    date.setDate(date.getDate() + index);

    return {
      key: localDayKey(date),
      date,
      added: 0,
      removed: 0,
      count: 0,
    };
  });

  const lookup = new Map(
    rows.map((row) => [row.key, row])
  );

  let count = 0;
  let added = 0;
  let removed = 0;

  for (const item of page.items) {
    const date = new Date(item.createdAtUtc);

    if (date < start || date >= end) {
      continue;
    }

    const row = lookup.get(localDayKey(date));

    if (!row) {
      continue;
    }

    row.count += 1;
    count += 1;

    if (item.quantityChange > 0) {
      row.added += item.quantityChange;
      added += item.quantityChange;
    } else {
      row.removed -= item.quantityChange;
      removed -= item.quantityChange;
    }
  }

  return {
    rows: rows.map((row) => ({
      ...row,

      // Partial history cannot establish zero activity
      // on days without a loaded record.
      added:
        page.hasMore && row.count === 0
          ? null
          : row.added,

      removed:
        page.hasMore && row.count === 0
          ? null
          : row.removed,
    })),

    count,
    added,
    removed,
    partial: page.hasMore,
    start,
    end,
  };
}

export function chartTicks(maximum) {
  const maximumValue = Number.isFinite(maximum)
    ? Math.max(0, maximum)
    : 0;

  const roughStep =
    maximumValue > 0 ? maximumValue / 4 : 1;

  const power = 10 ** Math.floor(Math.log10(roughStep));
  const fraction = roughStep / power;

  const niceFraction =
    fraction <= 1
      ? 1
      : fraction <= 2
        ? 2
        : fraction <= 5
          ? 5
          : 10;

  const step = Math.max(1, niceFraction * power);

  const intervals = Math.max(
    1,
    Math.ceil(maximumValue / step)
  );

  return Array.from(
    { length: intervals + 1 },
    (_, index) => index * step
  );
}