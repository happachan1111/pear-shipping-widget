// イベント（季節行事・通常業務）の定義。運営カレンダーの record_type と色はここだけで管理する。

export type EventKey =
  | "normal"
  | "mother"
  | "father"
  | "aged"
  | "valentine"
  | "white"
  | "pear"
  | "crab";

export type EventDef = {
  key: EventKey;
  label: string;
  /** 運営カレンダーの予定を保存するときの record_type（既存データと共通） */
  scheduleType: string;
  color: string;
  partners: string[];
};

export const EVENTS: EventDef[] = [
  { key: "normal", label: "通常", scheduleType: "operations_schedule", color: "#52666e", partners: [] },
  { key: "mother", label: "母の日", scheduleType: "mothers_day_schedule", color: "#9c315d", partners: ["福田屋", "坂根屋", "RSL", "日比谷花壇"] },
  { key: "father", label: "父の日", scheduleType: "fathers_day_schedule", color: "#236db7", partners: ["別所かまぼこ", "山芳海産", "シーライフ", "前田水産", "RSL"] },
  { key: "aged", label: "敬老の日", scheduleType: "respect_for_aged_day_schedule", color: "#855321", partners: ["福田屋", "坂根屋", "RSL"] },
  { key: "valentine", label: "バレンタイン", scheduleType: "valentine_white_day_schedule", color: "#8f405b", partners: ["福田屋", "坂根屋"] },
  { key: "white", label: "ホワイトデー", scheduleType: "white_day_schedule", color: "#62549b", partners: ["福田屋", "坂根屋"] },
  { key: "pear", label: "梨・柿", scheduleType: "pear_operations_schedule", color: "#39794d", partners: [] },
  { key: "crab", label: "カニ", scheduleType: "crab_operations_schedule", color: "#b34437", partners: [] },
];

export const EVENT_BY_KEY = Object.fromEntries(EVENTS.map((e) => [e.key, e])) as Record<EventKey, EventDef>;
export const EVENT_BY_TYPE: Record<string, EventDef> = Object.fromEntries(EVENTS.map((e) => [e.scheduleType, e]));

export const CATEGORIES = ["出荷OK", "出荷NG", "発注NG", "備品準備", "集計", "その他"] as const;
export type Category = (typeof CATEGORIES)[number];

/** 予定名が空でも保存できる区分 */
export const TITLE_OPTIONAL: readonly string[] = ["発注NG", "出荷OK", "出荷NG"];

/** 旧データの区分名を今の区分にそろえる */
export function normalizeCategory(value: unknown): Category {
  const c = typeof value === "string" ? value : "";
  if (!c || ["準備", "備品", "備品資材", "備品準備"].includes(c)) return "備品準備";
  if (c === "出荷注意") return "その他";
  return (CATEGORIES as readonly string[]).includes(c) ? (c as Category) : "その他";
}
