// 運営カレンダーの予定データ。画面から切り離した純粋な関数だけを置き、テストで確認する。
import { EVENT_BY_KEY, EVENT_BY_TYPE, TITLE_OPTIONAL, normalizeCategory, type Category, type EventKey } from "./events.ts";
import type { OrderRow } from "./api.ts";

export const EXCLUSION_TYPE = "portal_schedule_exclusion";

export type Schedule = {
  id: string;
  event: EventKey;
  date: string;
  endDate: string;
  title: string;
  category: Category;
  partner: string;
  details: string;
  done: boolean;
  /** 共有データ上の元の行。初期予定でまだ保存されていなければ null */
  raw: OrderRow | null;
};

export type ScheduleForm = {
  event: EventKey;
  date: string;
  endDate: string;
  title: string;
  category: Category;
  partner: string;
  details: string;
  done: boolean;
};

export type SeedFile = Record<string, Array<Record<string, unknown>>>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(s: unknown): s is string {
  if (typeof s !== "string" || !DATE_RE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function todayJST(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(now);
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function parseMemo(memo: unknown): Record<string, unknown> {
  if (typeof memo !== "string" || !memo) return {};
  try {
    const m = JSON.parse(memo);
    return m && typeof m === "object" && !Array.isArray(m) ? m : {};
  } catch {
    return {};
  }
}

function commentText(c: unknown): string {
  if (typeof c === "string") return c;
  if (c && typeof c === "object") {
    const o = c as Record<string, unknown>;
    for (const k of ["text", "message", "content"]) if (typeof o[k] === "string") return o[k] as string;
    return JSON.stringify(c);
  }
  return "";
}

function joinDetails(details: unknown, comments: unknown): string {
  const old = (Array.isArray(comments) ? comments : []).map(commentText).filter((t) => t.trim());
  return [typeof details === "string" ? details : "", old.length ? "【以前のコメント】\n" + old.join("\n\n") : ""]
    .filter(Boolean)
    .join("\n\n");
}

function toSchedule(id: string, event: EventKey, date: string, m: Record<string, unknown>, comments: unknown, raw: OrderRow | null): Schedule | null {
  if (!id || !isValidDate(date)) return null;
  const endDate = isValidDate(m.endDate) && m.endDate >= date ? m.endDate : date;
  return {
    id,
    event,
    date,
    endDate,
    title: typeof m.title === "string" ? m.title : "",
    category: normalizeCategory(m.category),
    partner: typeof m.partner === "string" ? m.partner : "",
    details: joinDetails(m.details, comments),
    done: m.done === true,
    raw,
  };
}

export function fromRow(row: OrderRow): Schedule | null {
  const ev = EVENT_BY_TYPE[row.record_type];
  if (!ev) return null;
  return toSchedule(String(row.id), ev.key, row.date, parseMemo(row.memo), row.comments, row);
}

export function seedsFrom(file: SeedFile): Schedule[] {
  const out: Schedule[] = [];
  for (const [event, items] of Object.entries(file)) {
    if (!(event in EVENT_BY_KEY) || !Array.isArray(items)) continue;
    for (const item of items) {
      const s = toSchedule(String(item.id ?? ""), event as EventKey, String(item.date ?? ""), item, [], null);
      if (s) out.push(s);
    }
  }
  return out;
}

/** 共有データと初期予定をまとめる。共有データに同じIDがあれば共有データを優先し、非表示にした初期予定は除く。 */
export function combine(rows: OrderRow[], seeds: Schedule[]): Schedule[] {
  const excluded = new Set(
    rows.filter((r) => r.record_type === EXCLUSION_TYPE).map((r) => parseMemo(r.memo).sourceId).filter(Boolean).map(String),
  );
  const remote = rows.map(fromRow).filter((s): s is Schedule => s !== null);
  const ids = new Set(remote.map((s) => s.id));
  return [...remote, ...seeds.filter((s) => !ids.has(s.id))]
    .filter((s) => !excluded.has(s.id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.event.localeCompare(b.event) || a.title.localeCompare(b.title, "ja") || a.id.localeCompare(b.id));
}

export function displayTitle(s: Pick<Schedule, "title" | "category">): string {
  return s.title || (TITLE_OPTIONAL.includes(s.category) ? s.category : "予定名未設定");
}

export function coversDate(s: Schedule, date: string): boolean {
  return s.date <= date && s.endDate >= date;
}

/** ホームのお知らせ：開始7日前から終了日まで */
export function upcoming(all: Schedule[], today: string, daysAhead = 7): Schedule[] {
  const until = addDays(today, daysAhead);
  return all.filter((s) => s.date <= until && s.endDate >= today);
}

export function validateForm(f: ScheduleForm): string | null {
  if (!isValidDate(f.date)) return "日付を入力してください。";
  if (f.endDate && !isValidDate(f.endDate)) return "終了日の形式が正しくありません。";
  if (f.endDate && f.endDate < f.date) return "終了日は開始日以降にしてください。";
  if (!TITLE_OPTIONAL.includes(f.category) && !f.title.trim()) return "予定名を入力してください。";
  return null;
}

/** 保存する行を作る。既存の行にある知らない項目（旧画面が使う項目）は消さずに残す。 */
export function buildRow(existing: OrderRow | null, id: string, f: ScheduleForm): OrderRow {
  const memo = parseMemo(existing?.memo);
  const ev = EVENT_BY_KEY[f.event];
  const partner = f.partner.trim();
  const oldComments = Array.isArray(existing?.comments) ? existing!.comments : [];
  const legacy = Array.isArray(memo.legacyScheduleComments) ? (memo.legacyScheduleComments as unknown[]) : [];
  return {
    ...(existing ?? {}),
    id,
    date: f.date,
    partner: ev.label + (partner ? ":" + partner : ""),
    record_type: ev.scheduleType,
    order_count: existing?.order_count ?? 0,
    ship_count: existing?.ship_count ?? 0,
    sheet_url: existing?.sheet_url ?? "",
    memo: JSON.stringify({
      ...memo,
      title: f.title.trim(),
      endDate: f.endDate && f.endDate !== f.date ? f.endDate : null,
      category: f.category,
      partner,
      details: f.details.trim(),
      done: f.done,
      ...(oldComments.length ? { legacyScheduleComments: [...legacy, ...oldComments] } : {}),
    }),
    comments: [],
  };
}

/** 初期予定を消すときは、再表示を防ぐ「非表示」レコードを残す */
export function exclusionRow(s: Schedule, existingId?: string): OrderRow {
  return {
    id: existingId ?? "portal-schedule-exclusion|" + s.id,
    date: s.date,
    partner: "運営カレンダー・取り込み予定の非表示",
    record_type: EXCLUSION_TYPE,
    order_count: 0,
    ship_count: 0,
    sheet_url: "",
    memo: JSON.stringify({ sourceId: s.id, event: s.event, title: s.title }),
    comments: [],
  };
}

/** 編集を始めてから他の画面で変更されていないか */
export function isUnchanged(baseline: OrderRow | null, latest: OrderRow | undefined): boolean {
  if (!baseline) return latest === undefined;
  return latest !== undefined && JSON.stringify(latest) === JSON.stringify(baseline);
}

export function formFrom(s: Schedule | null, defaults: Partial<ScheduleForm> = {}): ScheduleForm {
  return {
    event: s?.event ?? defaults.event ?? "normal",
    date: s?.date ?? defaults.date ?? todayJST(),
    endDate: s && s.endDate !== s.date ? s.endDate : "",
    title: s?.title ?? "",
    category: s?.category ?? "備品準備",
    partner: s?.partner ?? "",
    details: s?.details ?? "",
    done: s?.done ?? false,
  };
}
