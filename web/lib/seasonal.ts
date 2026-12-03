// 季節イベント（予測・カード同梱率・伝票発行）のデータ処理。旧画面と同じ形式で読み書きする。
import type { OrderRow } from "./api.ts";

export type SeasonalKey = "mother" | "father" | "aged" | "valentine" | "white";

export const SEASONAL: { key: SeasonalKey; label: string; invoicePartners: string[] }[] = [
  { key: "mother", label: "母の日", invoicePartners: ["福田屋", "坂根屋", "日比谷花壇"] },
  { key: "father", label: "父の日", invoicePartners: ["別所かまぼこ", "山芳海産", "シーライフ"] },
  { key: "aged", label: "敬老の日", invoicePartners: ["福田屋", "坂根屋"] },
  { key: "valentine", label: "バレンタイン", invoicePartners: ["福田屋", "坂根屋"] },
  { key: "white", label: "ホワイトデー", invoicePartners: ["福田屋", "坂根屋"] },
];
export const SEASONAL_BY_KEY = Object.fromEntries(SEASONAL.map((s) => [s.key, s])) as Record<SeasonalKey, (typeof SEASONAL)[number]>;
export const isSeasonalKey = (v: string): v is SeasonalKey => v in SEASONAL_BY_KEY;

// 旧画面のラベル（record の partner 列に入る名前）。ホワイトデーだけ半角カナ
const LEGACY_LABEL: Record<SeasonalKey, string> = { mother: "母の日", father: "父の日", aged: "敬老の日", valentine: "バレンタイン", white: "ﾎﾜｲﾄﾃﾞｰ" };

export const TYPES = { forecast: "event_forecast", card: "event_card_rate", invoice: "event_invoice_cloud" } as const;
export const DELETED_TYPE = "seasonal_deleted_v1";
export type Kind = keyof typeof TYPES;

export type Forecast = { id: string; eventKey: SeasonalKey; year: number; partner: string; item: string; forecast: number; note: string; price?: number; seed?: boolean };
export type Card = { id: string; eventKey: SeasonalKey; year: number; partner: string; item: string; total: number; included: number; excluded: number; seed?: boolean };
export type Invoice = { id: string; eventKey: SeasonalKey; year: number; partner: string; issueDate: string; orderMemo: string; searchTitle: string; searchKey: string; count: number; shippingDate: string; seed?: boolean };
export type SeasonalSeeds = { invoices: Invoice[]; forecasts: Forecast[]; cards: Card[] };
export type ItemOf<K extends Kind> = K extends "forecast" ? Forecast : K extends "card" ? Card : Invoice;

function memoOf(r: OrderRow): Record<string, unknown> {
  try {
    const m = JSON.parse(r.memo || "{}");
    return m && typeof m === "object" ? m : {};
  } catch {
    return {};
  }
}
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** Excel のシリアル値（例 44965）を「2月8日」にする */
export function shipDate(v: unknown): string {
  const raw = str(v).trim();
  if (/^\d{5}(?:\.\d+)?$/.test(raw)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(raw)) * 86400000);
    return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
  }
  return raw;
}

export function parseForecast(r: OrderRow): Forecast {
  const m = memoOf(r);
  const f: Forecast = { id: String(r.id), eventKey: m.eventKey as SeasonalKey, year: num(m.year), partner: str(m.partner), item: str(m.item), forecast: num(m.forecast ?? r.ship_count), note: str(m.note) };
  if (m.price !== undefined && m.price !== null && m.price !== "") f.price = num(m.price);
  return f;
}
export function parseCard(r: OrderRow): Card {
  const m = memoOf(r);
  const included = num(m.included) || num(r.order_count);
  const excluded = num(m.excluded) || num(r.ship_count);
  return { id: String(r.id), eventKey: m.eventKey as SeasonalKey, year: num(m.year), partner: str(m.partner) || "全体", item: str(m.item) || "全体", total: num(m.total) || included + excluded, included, excluded };
}
export function parseInvoice(r: OrderRow): Invoice {
  const m = memoOf(r);
  return { id: String(r.id), eventKey: m.eventKey as SeasonalKey, year: num(m.year), partner: str(m.partner), issueDate: str(m.issueDate) || r.date, orderMemo: str(m.orderMemo), searchTitle: str(m.searchTitle), searchKey: str(m.searchKey), count: num(m.count), shippingDate: shipDate(m.shippingDate) };
}

const strip = <T extends { seed?: boolean }>(x: T) => {
  const { seed: _seed, ...rest } = x;
  return rest;
};

/** 保存用の行（旧画面の forecastBody / cardBody / invoiceBody と同じ形）。既存の知らない memo 項目は残す */
export function toRow<K extends Kind>(kind: K, x: ItemOf<K>, existing?: OrderRow): OrderRow {
  const base = existing ? memoOf(existing) : {};
  const label = LEGACY_LABEL[x.eventKey];
  const common = { sheet_url: existing?.sheet_url ?? "", comments: Array.isArray(existing?.comments) ? existing!.comments : [] };
  if (kind === "forecast") {
    const f = x as Forecast;
    return { ...common, id: f.id, date: `${f.year}-01-01`, partner: `アイテム別予測:${label}:${f.partner}:${f.item}`, record_type: TYPES.forecast, order_count: 0, ship_count: f.forecast, memo: JSON.stringify({ ...base, ...strip(f) }) };
  }
  if (kind === "card") {
    const c = x as Card;
    return { ...common, id: c.id, date: `${c.year}-01-01`, partner: `カード同梱率:${label}:${c.partner}:${c.item}`, record_type: TYPES.card, order_count: c.included, ship_count: c.excluded, memo: JSON.stringify({ ...base, ...strip(c) }) };
  }
  const v = x as Invoice;
  return { ...common, id: v.id, date: v.issueDate, partner: `伝票発行:${label}:${v.partner}`, record_type: TYPES.invoice, order_count: v.count, ship_count: 0, memo: JSON.stringify({ ...base, ...strip(v) }) };
}

/** 削除記録の照合キー（seasonal-delete-support-v112.js と同じ） */
export function deleteKey(kind: Kind, x: Forecast | Card | Invoice): string {
  if (kind === "invoice") {
    const v = x as Invoice;
    return JSON.stringify([v.eventKey, +v.year, v.partner, v.issueDate, v.searchTitle, v.searchKey]);
  }
  const f = x as Forecast | Card;
  return JSON.stringify([f.eventKey, +f.year, f.partner, f.item]);
}

/** 削除：同じIDのまま「削除済み」に書き換える（旧画面と同じ。初期データの再表示も防げる） */
export function deletedRow(kind: Kind, x: ItemOf<Kind>, current?: OrderRow): OrderRow {
  let memo: Record<string, unknown> = {};
  if (current) {
    try {
      memo = JSON.parse(current.memo || "{}");
    } catch {
      memo = { originalMemo: current.memo || "" };
    }
  }
  const meta = { kind, key: deleteKey(kind, x), eventKey: x.eventKey, year: x.year, partner: x.partner, originalType: current?.record_type ?? TYPES[kind] };
  const base: OrderRow = current
    ? { ...current }
    : { id: x.id, date: (x as Invoice).issueDate || `${x.year}-01-01`, partner: x.partner, record_type: "", order_count: 0, ship_count: 0, sheet_url: "", memo: "", comments: [] };
  delete (base as Partial<OrderRow>).updated_at;
  return { ...base, id: x.id, record_type: DELETED_TYPE, memo: JSON.stringify({ ...memo, deletedInfo: meta }) };
}

function deletedSets(rows: OrderRow[]) {
  const ids = new Set<string>();
  const keys = new Set<string>();
  for (const r of rows) {
    if (r.record_type !== DELETED_TYPE) continue;
    ids.add(String(r.id));
    const info = memoOf(r).deletedInfo as { kind?: string; key?: string } | undefined;
    if (info?.kind && info.key) keys.add(info.kind + "\u0000" + info.key);
  }
  return { ids, keys };
}

export type EventData = { forecasts: Forecast[]; cards: Card[]; invoices: Invoice[] };

/** 共有データと初期データを合わせて、1イベント分のデータを作る */
export function buildEventData(rows: OrderRow[], seeds: SeasonalSeeds, event: SeasonalKey): EventData {
  const del = deletedSets(rows);
  const remoteIds = new Set(rows.filter((r) => r.record_type !== DELETED_TYPE).map((r) => String(r.id)));
  const isDeleted = (kind: Kind, x: Forecast | Card | Invoice) => del.ids.has(x.id) || del.keys.has(kind + "\u0000" + deleteKey(kind, x));

  function merge<K extends Kind>(kind: K, parse: (r: OrderRow) => ItemOf<K>, seedList: ItemOf<K>[]): ItemOf<K>[] {
    const remote = rows.filter((r) => r.record_type === TYPES[kind]).map(parse).filter((x) => x.eventKey === event);
    const keys = new Set(remote.map((x) => deleteKey(kind, x)));
    const extra = seedList
      .filter((s) => s.eventKey === event && !remoteIds.has(s.id) && !keys.has(deleteKey(kind, s)) && !isDeleted(kind, s))
      .map((s) => ({ ...s, seed: true }));
    return [...remote, ...extra];
  }

  let forecasts = merge("forecast", parseForecast, seeds.forecasts);
  // 旧画面（forecast-excel）は父の日の予測から別所かまぼこを除いている
  if (event === "father") forecasts = forecasts.filter((f) => f.partner !== "別所かまぼこ");
  return {
    forecasts,
    cards: merge("card", parseCard, seeds.cards),
    invoices: merge("invoice", parseInvoice, seeds.invoices),
  };
}

export const yearsOf = (items: { year: number }[], current: number) =>
  [...new Set([current, ...items.map((x) => x.year).filter(Boolean)])].sort((a, b) => b - a);

export const cardRate = (c: Pick<Card, "included" | "total">) => (c.total > 0 ? Math.round((c.included / c.total) * 1000) / 10 : 0);

export function newId(kind: Kind, event: SeasonalKey, year: number): string {
  const prefix = kind === "forecast" ? "event-forecast" : kind === "card" ? "event-card" : "event-invoice";
  return `${prefix}|${event}|${year}|${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}
