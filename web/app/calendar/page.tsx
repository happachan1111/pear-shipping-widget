"use client";
import { useEffect, useMemo, useState } from "react";
import { ScheduleDialog } from "@/components/ScheduleDialog";
import { CategoryBadge, LegendDot, ScheduleItem } from "@/components/ScheduleParts";
import { useScheduleActions } from "@/components/useScheduleActions";
import { CATEGORIES, EVENTS, EVENT_BY_KEY, type Category, type EventKey } from "@/lib/events";
import { coversDate, displayTitle, todayJST, type Schedule } from "@/lib/schedule";

const WEEKDAYS = "日月火水木金土";

function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** 月をカレンダーの週ごとに分ける（前後の空白日は null） */
function weeksOf(month: string): (string | null)[][] {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const start = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const cells: (string | null)[] = [
    ...Array(start).fill(null),
    ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

function useIsNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(max-width: 700px)");
    const f = () => setNarrow(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return narrow;
}

export default function CalendarPage() {
  const s = useScheduleActions();
  const today = todayJST();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [eventFilter, setEventFilter] = useState<EventKey | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<Category | "all">("all");
  const [query, setQuery] = useState("");
  const [hideDone, setHideDone] = useState(false);
  const [view, setView] = useState<"grid" | "list">("grid");
  const narrow = useIsNarrow();
  const listMode = narrow || view === "list";

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return s.items.filter(
      (r) =>
        (eventFilter === "all" || r.event === eventFilter) &&
        (categoryFilter === "all" || r.category === categoryFilter) &&
        (!hideDone || !r.done) &&
        (!q || [displayTitle(r), r.partner, r.details, EVENT_BY_KEY[r.event].label].join(" ").toLocaleLowerCase().includes(q)),
    );
  }, [s.items, eventFilter, categoryFilter, query, hideDone]);

  const weeks = useMemo(() => weeksOf(month), [month]);
  const byDate = useMemo(() => {
    const map = new Map<string, Schedule[]>();
    for (const d of weeks.flat()) {
      if (!d) continue;
      const list = filtered.filter((r) => coversDate(r, d));
      if (list.length) map.set(d, list);
    }
    return map;
  }, [weeks, filtered]);
  const monthCount = new Set([...byDate.values()].flat().map((r) => r.id)).size;
  const [y, m] = month.split("-").map(Number);

  return (
    <div className="page calendarPage">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">TEARLUM PORTAL</p>
          <h1>運営カレンダー</h1>
          <p className="lead">通常の業務と季節イベントの予定を、ひとつに。</p>
        </div>
        <div className="actions">
          <button type="button" onClick={() => void s.reload()} disabled={s.state === "loading"}>再読み込み</button>
          <button type="button" className="primary" onClick={() => s.openNew({ event: eventFilter === "all" ? "normal" : eventFilter, date: today.startsWith(month) ? today : month + "-01" })} disabled={s.state !== "ready"}>
            ＋ 予定を追加
          </button>
        </div>
      </header>

      <section className="controls" aria-label="表示の切り替え">
        <div className="monthNav">
          <button type="button" className="navArrow" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="前の月">‹</button>
          <h2>{y}年{m}月</h2>
          <button type="button" className="navArrow" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="次の月">›</button>
          <button type="button" onClick={() => setMonth(today.slice(0, 7))}>今月</button>
          <span className="spacer" />
          <input type="month" value={month} onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && setMonth(e.target.value)} aria-label="年月を選ぶ" />
        </div>
        <div className="filters">
          <label>
            イベント
            <select value={eventFilter} onChange={(e) => setEventFilter(e.target.value as EventKey | "all")}>
              <option value="all">すべて</option>
              {EVENTS.map((ev) => <option key={ev.key} value={ev.key}>{ev.label}</option>)}
            </select>
          </label>
          <label>
            区分
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value as Category | "all")}>
              <option value="all">すべて</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="grow">
            検索
            <input type="search" placeholder="予定名・取引先で検索" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <label className="checkField small">
            <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />
            <span>完了を隠す</span>
          </label>
          {!narrow && (
            <div className="segmented" role="group" aria-label="表示形式">
              <button type="button" aria-pressed={view === "grid"} onClick={() => setView("grid")}>月表示</button>
              <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>一覧</button>
            </div>
          )}
        </div>
      </section>

      <p className={"status" + (s.state === "error" ? " error" : "")} role="status">
        {s.state === "loading" && "共有データを読み込んでいます…"}
        {s.state === "error" && `${s.error}。「再読み込み」をお試しください。`}
        {s.state === "ready" && `共有データ接続済み · 全${s.items.length}件 / この月 ${monthCount}件`}
      </p>
      {s.notice && <p className="alert" role="alert">{s.notice} <button type="button" onClick={s.dismissNotice}>閉じる</button></p>}

      <div className="legend" aria-label="凡例">
        {EVENTS.map((ev) => <LegendDot key={ev.key} event={ev.key} />)}
      </div>
      <details className="howto">
        <summary>使い方・区分の見方</summary>
        <ul>
          <li>日付の「＋」で予定を追加、予定を押すと編集できます。</li>
          <li>予定の左のチェックで「完了」にできます。「完了を隠す」で非表示にできます。</li>
        </ul>
        <div className="categoryLegend">{CATEGORIES.map((c) => <CategoryBadge key={c} category={c} />)}</div>
      </details>

      {listMode ? (
        <section className="agenda">
          {byDate.size === 0 && s.state === "ready" && <p className="status">この月に表示する予定はありません。</p>}
          {[...byDate].map(([date, list]) => (
            <section key={date} className={"agendaDay" + (date === today ? " today" : "")}>
              <h3>{Number(date.slice(5, 7))}月{Number(date.slice(8))}日（{WEEKDAYS[new Date(date + "T12:00:00Z").getUTCDay()]}）</h3>
              <div className="scheduleList">
                {list.map((r) => (
                  <ScheduleItem key={r.id} item={r} onOpen={s.openEdit} onToggle={s.toggle} busy={s.busyId !== null} />
                ))}
              </div>
            </section>
          ))}
        </section>
      ) : (
        <section className="monthGrid" aria-label={`${y}年${m}月`}>
          <div className="week weekHead" aria-hidden="true">
            {[...WEEKDAYS].map((w) => <div key={w} className="day">{w}</div>)}
          </div>
          {weeks.map((week, i) => (
            <div className="week" key={i}>
              {week.map((date, j) =>
                date ? (
                  <div key={date} className={"day" + (date === today ? " today" : "")}>
                    <div className="dayHeader">
                      <span className="dayNumber">{Number(date.slice(8))}</span>
                      <button type="button" className="addDay" disabled={s.state !== "ready"} onClick={() => s.openNew({ date, event: eventFilter === "all" ? "normal" : eventFilter })} aria-label={`${date}に予定を追加`}>＋</button>
                    </div>
                    <div className="dayEntries">
                      {(byDate.get(date) ?? []).map((r) => (
                        <ScheduleItem key={r.id} item={r} compact onOpen={s.openEdit} onToggle={s.toggle} busy={s.busyId !== null} />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div key={"x" + j} className="day outside" />
                ),
              )}
            </div>
          ))}
        </section>
      )}

      <ScheduleDialog open={s.dialog} onClose={s.closeDialog} onSave={s.save} onDelete={s.remove} />
    </div>
  );
}
