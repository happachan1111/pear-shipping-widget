// 既存の Cloudflare Worker（共有データ）への接続。
// データの保存先は今のポータルと同じなので、新旧どちらの画面で編集しても同じデータが見える。

export const API_BASE =
  process.env.NEXT_PUBLIC_PORTAL_API ?? "https://flat-disk-51b0.sasaki-8ef.workers.dev";

/** 旧画面（GitHub Pages）の場所。まだ移植していない機能はここを開く */
export const LEGACY_BASE =
  process.env.NEXT_PUBLIC_LEGACY_BASE ?? "https://happachan1111.github.io/pear-shipping-widget/";

export type OrderRow = {
  id: string;
  date: string;
  partner: string;
  record_type: string;
  order_count: number;
  ship_count: number;
  sheet_url: string;
  memo: string;
  comments: unknown[];
  updated_at?: number;
};

export type OrdersData = { rows: OrderRow[]; activity: { text: string; created_at: number }[] };

export class ApiError extends Error {
  constructor(message: string, readonly timeout = false) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 20000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(API_BASE + path, {
      cache: "no-store",
      credentials: "omit",
      ...init,
      headers: init.body ? { "Content-Type": "application/json" } : undefined,
      signal: controller.signal,
    });
    if (!res.ok) throw new ApiError(`接続先の応答: ${res.status}`);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error)?.name === "AbortError") throw new ApiError("応答がありません（時間切れ）", true);
    throw new ApiError("共有データに接続できません");
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOrders(): Promise<OrdersData> {
  const data = await request<OrdersData>("/orders/data");
  if (!Array.isArray(data?.rows)) throw new ApiError("データの形式が正しくありません");
  return data;
}

export function createRow(row: OrderRow) {
  return request<{ ok: boolean; id: string }>("/orders/rows", { method: "POST", body: JSON.stringify(row) });
}

export function updateRow(row: OrderRow) {
  return request<{ ok: boolean }>("/orders/rows/" + encodeURIComponent(row.id), {
    method: "PUT",
    body: JSON.stringify(row),
  });
}

export function deleteRow(id: string) {
  return request<{ ok: boolean }>("/orders/rows/" + encodeURIComponent(id), { method: "DELETE" });
}
