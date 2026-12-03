import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildEventData, cardRate, deleteKey, deletedRow, parseCard, parseInvoice, shipDate, toRow, type Invoice, type SeasonalSeeds } from "./seasonal.ts";
import type { OrderRow } from "./api.ts";

const inv = (over: Partial<Invoice> = {}): Invoice => ({
  id: "s1", eventKey: "valentine", year: 2026, partner: "福田屋", issueDate: "2026-02-03",
  orderMemo: "2月3日発行 福01。", searchTitle: "2月3日発行", searchKey: "01", count: 100, shippingDate: "2月8日", ...over,
});
const seeds = (over: Partial<SeasonalSeeds> = {}): SeasonalSeeds => ({ invoices: [], forecasts: [], cards: [], ...over });

test("Excel のシリアル値の出荷日を日付にする", () => {
  assert.equal(shipDate("44965"), "2月8日");
  assert.equal(shipDate("8・9"), "8・9");
  assert.equal(shipDate(null), "");
});

test("保存した行を読み直すと同じ内容になる（旧画面と同じ形）", () => {
  const row = toRow("invoice", inv());
  assert.equal(row.record_type, "event_invoice_cloud");
  assert.equal(row.partner, "伝票発行:バレンタイン:福田屋");
  assert.equal(row.order_count, 100);
  const back = parseInvoice(row);
  assert.deepEqual(back, inv());
  assert.equal("seed" in JSON.parse(row.memo), false);
});

test("ホワイトデーは旧画面と同じ半角カナのラベル", () => {
  assert.equal(toRow("invoice", inv({ eventKey: "white" })).partner, "伝票発行:ﾎﾜｲﾄﾃﾞｰ:福田屋");
});

test("カードは memo がなくても列から読む", () => {
  const r: OrderRow = { id: "c", date: "2025-01-01", partner: "", record_type: "event_card_rate", order_count: 70, ship_count: 30, sheet_url: "", memo: JSON.stringify({ eventKey: "father", year: 2025 }), comments: [] };
  const c = parseCard(r);
  assert.equal(c.total, 100);
  assert.equal(cardRate(c), 70);
});

test("初期データは共有データに同じIDか同じ内容があれば出さない", () => {
  const rows = [toRow("invoice", inv({ id: "remote-1" }))];
  const d = buildEventData(rows, seeds({ invoices: [inv({ id: "s1" }), inv({ id: "s2", searchKey: "02" }), inv({ id: "remote-1", searchKey: "03" })] }), "valentine");
  assert.deepEqual(d.invoices.map((x) => [x.id, !!x.seed]), [["remote-1", false], ["s2", true]]);
});

test("削除済み（同じID・同じキー）の初期データは出さない", () => {
  const s1 = inv({ id: "s1" }), s2 = inv({ id: "s2", searchKey: "02" });
  const rows = [deletedRow("invoice", s1), { ...deletedRow("invoice", s2), id: "seasonal-deleted|x" }];
  const d = buildEventData(rows, seeds({ invoices: [s1, s2, inv({ id: "s3", searchKey: "03" })] }), "valentine");
  assert.deepEqual(d.invoices.map((x) => x.id), ["s3"]);
});

test("共有データの行を削除すると同じIDのまま削除済みになり、memo は残る", () => {
  const current = { ...toRow("invoice", inv({ id: "r" })), updated_at: 1 };
  const out = deletedRow("invoice", inv({ id: "r" }), current);
  assert.equal(out.id, "r");
  assert.equal(out.record_type, "seasonal_deleted_v1");
  assert.equal("updated_at" in out, false);
  const memo = JSON.parse(out.memo);
  assert.equal(memo.searchKey, "01");
  assert.equal(memo.deletedInfo.key, deleteKey("invoice", inv()));
});

test("父の日の予測から別所かまぼこを除く（旧画面と同じ）", () => {
  const f = (p: string, id: string) => ({ id, eventKey: "father" as const, year: 2026, partner: p, item: "A", forecast: 1, note: "" });
  const d = buildEventData([], seeds({ forecasts: [f("別所かまぼこ", "a"), f("山芳海産", "b")] }), "father");
  assert.deepEqual(d.forecasts.map((x) => x.partner), ["山芳海産"]);
});

test("取り出した初期データファイルが読める", () => {
  const file = JSON.parse(readFileSync(new URL("../public/seasonal-seeds.json", import.meta.url), "utf8")) as SeasonalSeeds;
  assert.ok(file.invoices.length > 500);
  assert.ok(file.invoices.every((x) => !/^\d{5}$/.test(x.shippingDate)));
  const d = buildEventData([], file, "mother");
  assert.ok(d.forecasts.length > 0 && d.invoices.length > 0);
});
