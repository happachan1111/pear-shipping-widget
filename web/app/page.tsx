"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { HomeClock } from "@/components/HomeClock";
import { ScheduleDialog } from "@/components/ScheduleDialog";
import { ScheduleItem } from "@/components/ScheduleParts";
import { useScheduleActions } from "@/components/useScheduleActions";
import { todayJST, upcoming } from "@/lib/schedule";
import { NAV } from "@/lib/nav";

export default function HomePage() {
  const s = useScheduleActions();
  const [showDone, setShowDone] = useState(false);
  const today = todayJST();
  const notices = useMemo(() => upcoming(s.items, today), [s.items, today]);
  const visible = showDone ? notices : notices.filter((n) => !n.done);
  const doneCount = notices.length - notices.filter((n) => !n.done).length;
  const tools = NAV.slice(1);

  return (
    <div className="page home">
      <header className="pageHeader">
        <h1>ホーム</h1>
        <HomeClock />
      </header>

      <section className="card" aria-labelledby="noticeHeading">
        <header className="cardHeader">
          <div>
            <h2 id="noticeHeading">直近のお知らせ</h2>
            <p className="help">運営カレンダーの予定を、開始7日前から終了日まで表示します。済んだものはチェックを入れてください。</p>
          </div>
          <div className="actions">
            <label className="checkField small">
              <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
              <span>完了も表示{doneCount ? `（${doneCount}）` : ""}</span>
            </label>
            <button type="button" onClick={() => void s.reload()} disabled={s.state === "loading"}>更新</button>
          </div>
        </header>

        {s.notice && <p className="alert" role="alert">{s.notice} <button type="button" onClick={s.dismissNotice}>閉じる</button></p>}
        {s.state === "loading" && s.items.length === 0 && <p className="status">お知らせを読み込み中…</p>}
        {s.state === "error" && <p className="status error">{s.error}。「更新」をお試しください。</p>}
        {s.state !== "error" && !(s.state === "loading" && s.items.length === 0) && visible.length === 0 && (
          <p className="status">直近7日間の予定はありません。</p>
        )}

        <div className="scheduleList">
          {visible.map((n) => (
            <ScheduleItem key={n.id} item={n} showDate onOpen={s.openEdit} onToggle={s.toggle} busy={s.busyId !== null} />
          ))}
        </div>
        <Link href="/calendar" className="moreLink">運営カレンダーを開く →</Link>
      </section>

      <section aria-label="業務ツール" className="tiles">
        <Link href="/calendar" className="tile">
          <strong>運営カレンダー</strong>
          <small>予定を確認・登録</small>
        </Link>
        {tools.map((g) => (
          <div className="tile group" key={g.title}>
            <strong>{g.title}</strong>
            <div className="tileLinks">
              {g.links.map((l) => (
                <a key={l.href} href={l.href} target={l.legacy ? "_blank" : undefined} rel={l.legacy ? "noopener" : undefined}>
                  {l.label}{l.legacy ? " ↗" : ""}
                </a>
              ))}
            </div>
          </div>
        ))}
      </section>

      <ScheduleDialog open={s.dialog} onClose={s.closeDialog} onSave={s.save} onDelete={s.remove} />
    </div>
  );
}
