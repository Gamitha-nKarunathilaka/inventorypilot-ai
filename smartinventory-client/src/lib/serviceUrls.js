const inventoryBase = (import.meta.env.VITE_INVENTORY_API_URL || "/api").replace(/\/+$/, "");
const jarvisBase = (import.meta.env.VITE_JARVIS_URL || "/agent").replace(/\/+$/, "");

export function inventoryUrl(path) {
  return inventoryBase + path;
}

export function jarvisUrl(path) {
  return jarvisBase + path;
}

export function jarvisSocketUrl(path) {
  const url = new URL(jarvisUrl(path), window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url;
}
