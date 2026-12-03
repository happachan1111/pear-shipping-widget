import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRow, combine, exclusionRow, fromRow, isUnchanged, seedsFrom, upcoming, validateForm, displayTitle, formFrom } from "./schedule.ts";
import type { OrderRow } from "./api.ts";

const row = (over: Partial<OrderRow>): OrderRow => ({
  id: "r1", date: "2026-05-01", partner: "母の日:福田屋", record_type: "mothers_day_schedule",
  order_count: 0, ship_count: 0, sheet_url: "", memo: "{}", comments: [], ...over,
});

test("共有データの予定を読み込み、旧区分名をそろえる", () => {
  const s = fromRow(row({ memo: JSON.stringify({ title: "資材発注", category: "備品", endDate: "2026-05-03", partner: "福田屋" }) }))!;
  assert.equal(s.event, "mother");
  assert.equal(s.category, "備品準備");
  assert.equal(s.endDate, "2026-05-03");
  assert.equal(s.done, false);
});

test("終了日が開始日より前なら開始日にそろえる", () => {
  const s = fromRow(row({ memo: JSON.stringify({ endDate: "2026-04-01" }) }))!;
  assert.equal(s.endDate, "2026-05-01");
});

test("予定以外の record_type は無視する", () => {
  assert.equal(fromRow(row({ record_type: "event_forecast" })), null);
});

test("壊れた memo でも落ちない", () => {
  const s = fromRow(row({ memo: "{壊れ" }))!;
  assert.equal(s.title, "");
});

test("初期予定は共有データに同じIDがあれば共有データを優先し、非表示にしたものは出さない", () => {
  const seeds = seedsFrom({ father: [
    { id: "a", date: "2026-06-01", title: "初期A", category: "準備" },
    { id: "b", date: "2026-06-02", title: "初期B" },
    { id: "c", date: "2026-06-03", title: "初期C" },
  ] });
  const rows = [
    row({ id: "a", record_type: "fathers_day_schedule", date: "2026-06-01", memo: JSON.stringify({ title: "保存済みA" }) }),
    row({ id: "x", record_type: "portal_schedule_exclusion", memo: JSON.stringify({ sourceId: "c" }) }),
  ];
  const all = combine(rows, seeds);
  assert.deepEqual(all.map((s) => s.title), ["保存済みA", "初期B"]);
});

test("保存時に知らない項目と以前のコメントを残す", () => {
  const existing = row({ memo: JSON.stringify({ title: "古い", custom: 1 }), comments: ["メモ1"] });
  const out = buildRow(existing, "r1", { ...formFrom(null), event: "mother", date: "2026-05-02", title: " 新しい ", category: "集計", partner: "坂根屋", details: "", done: true });
  const memo = JSON.parse(out.memo);
  assert.equal(memo.custom, 1);
  assert.equal(memo.title, "新しい");
  assert.equal(memo.done, true);
  assert.deepEqual(memo.legacyScheduleComments, ["メモ1"]);
  assert.equal(out.partner, "母の日:坂根屋");
  assert.deepEqual(out.comments, []);
});

test("入力チェック", () => {
  const f = { ...formFrom(null), date: "2026-05-02", title: "" };
  assert.equal(validateForm({ ...f, category: "備品準備" }), "予定名を入力してください。");
  assert.equal(validateForm({ ...f, category: "出荷NG" }), null);
  assert.equal(validateForm({ ...f, category: "出荷NG", endDate: "2026-05-01" }), "終了日は開始日以降にしてください。");
  assert.equal(displayTitle({ title: "", category: "出荷NG" }), "出荷NG");
});

test("お知らせは開始7日前から終了日まで", () => {
  const all = combine([
    row({ id: "soon", date: "2026-12-10" }),
    row({ id: "far", date: "2026-12-20" }),
    row({ id: "running", date: "2026-11-30", memo: JSON.stringify({ endDate: "2026-12-05" }) }),
    row({ id: "past", date: "2026-11-30" }),
  ], []);
  assert.deepEqual(upcoming(all, "2026-12-03").map((s) => s.id), ["running", "soon"]);
});

test("非表示レコードと競合チェック", () => {
  const s = seedsFrom({ white: [{ id: "w1", date: "2027-03-01", title: "W" }] })[0];
  assert.equal(exclusionRow(s).id, "portal-schedule-exclusion|w1");
  const r = row({});
  assert.equal(isUnchanged(r, { ...r }), true);
  assert.equal(isUnchanged(r, { ...r, memo: "{\"a\":1}" }), false);
  assert.equal(isUnchanged(null, undefined), true);
  assert.equal(isUnchanged(null, r), false);
});
