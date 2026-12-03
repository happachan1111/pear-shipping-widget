"use client";
import { Icon, type IconName } from "@/components/Icon";
import { EVENT_BY_KEY, type Category } from "@/lib/events";
import { displayTitle, type Schedule } from "@/lib/schedule";

const BADGE: Record<Category, { tone: string; icon: IconName }> = {
  出荷OK: { tone: "ok", icon: "check" },
  出荷NG: { tone: "ng", icon: "cross" },
  発注NG: { tone: "orderNg", icon: "orderBlock" },
  備品準備: { tone: "supply", icon: "supply" },
  集計: { tone: "tally", icon: "chart" },
  その他: { tone: "default", icon: "other" },
};

export function CategoryBadge({ category }: { category: Category }) {
  const b = BADGE[category];
  return (
    <span className={"categoryBadge " + b.tone}>
      <Icon name={b.icon} />
      <span>{category}</span>
    </span>
  );
}

export function LegendDot({ event }: { event: Schedule["event"] }) {
  const ev = EVENT_BY_KEY[event];
  return (
    <span className="legendItem" style={{ ["--event" as string]: ev.color }}>
      <i aria-hidden="true" />
      {ev.label}
    </span>
  );
}

export function formatRange(s: Schedule): string {
  const f = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
  return s.endDate !== s.date ? `${f(s.date)} ～ ${f(s.endDate)}` : f(s.date);
}

/** 予定1件（旧画面と同じ見た目）。左のチェックで完了／未完了、本文を押すと編集 */
export function ScheduleItem({
  item, onOpen, onToggle, busy, showDate = false, compact = false,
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
    <div className={"entry" + (item.done ? " done" : "") + (compact ? " compact" : "")} style={{ ["--event" as string]: ev.color }}>
      <label className="doneCheck" title={item.done ? "未完了に戻す" : "完了にする"}>
        <input
          type="checkbox"
          checked={item.done}
          disabled={busy}
          onChange={() => onToggle(item)}
          aria-label={`${displayTitle(item)}を${item.done ? "未完了に戻す" : "完了にする"}`}
        />
      </label>
      <button type="button" className="entryBody" onClick={() => onOpen(item)}>
        <span className="entryMeta">
          <span className="eventLabel">{showDate && <span className="entryDate">{formatRange(item)}</span>}{ev.label}</span>
          <CategoryBadge category={item.category} />
        </span>
        <strong>{displayTitle(item)}</strong>
        {item.partner && <small>{item.partner}</small>}
        {!showDate && item.endDate !== item.date && <small>期間 {item.date} ～ {item.endDate}</small>}
      </button>
    </div>
  );
}
