"use client";
import { EVENT_BY_KEY, type Category } from "@/lib/events";
import { displayTitle, type Schedule } from "@/lib/schedule";

const TONE: Record<Category, string> = {
  出荷OK: "ok",
  出荷NG: "ng",
  発注NG: "orderNg",
  備品準備: "supply",
  集計: "tally",
  その他: "other",
};

export function CategoryBadge({ category }: { category: Category }) {
  return <span className={"badge " + TONE[category]}>{category}</span>;
}

export function EventLabel({ event }: { event: Schedule["event"] }) {
  const ev = EVENT_BY_KEY[event];
  return (
    <span className="eventLabel" style={{ ["--event" as string]: ev.color }}>
      <i aria-hidden="true" />
      {ev.label}
    </span>
  );
}

export function formatRange(s: Schedule): string {
  const f = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
  return s.endDate !== s.date ? `${f(s.date)} ～ ${f(s.endDate)}` : f(s.date);
}

/** 予定1件。チェックで完了／未完了を切り替え、本文を押すと編集を開く */
export function ScheduleItem({
  item,
  onOpen,
  onToggle,
  busy,
  showDate = false,
  compact = false,
}: {
  item: Schedule;
  onOpen: (s: Schedule) => void;
  onToggle: (s: Schedule) => void;
  busy: boolean;
  showDate?: boolean;
  compact?: boolean;
}) {
  const ev = EVENT_BY_KEY[item.event];
  return (
    <div
      className={"scheduleItem" + (item.done ? " done" : "") + (compact ? " compact" : "")}
      style={{ ["--event" as string]: ev.color }}
    >
      <label className="doneCheck" title={item.done ? "未完了に戻す" : "完了にする"}>
        <input
          type="checkbox"
          checked={item.done}
          disabled={busy}
          onChange={() => onToggle(item)}
          aria-label={`${displayTitle(item)}を${item.done ? "未完了に戻す" : "完了にする"}`}
        />
      </label>
      <button type="button" className="scheduleBody" onClick={() => onOpen(item)}>
        <span className="scheduleMeta">
          {showDate && <span className="scheduleDate">{formatRange(item)}</span>}
          <EventLabel event={item.event} />
          <CategoryBadge category={item.category} />
        </span>
        <strong className="scheduleTitle">{displayTitle(item)}</strong>
        {!compact && item.partner && <small>{item.partner}</small>}
        {compact && item.endDate !== item.date && <small>{formatRange(item)}</small>}
      </button>
    </div>
  );
}
