"use client";
// ホーム（旧ポータルと同じ配置：お知らせ帯・運営カレンダーの大きいタイル・3つのタイル）
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScheduleDialog } from "@/components/ScheduleDialog";
import { ScheduleItem } from "@/components/ScheduleParts";
import { Icon } from "@/components/Icon";
import { useScheduleActions } from "@/components/useScheduleActions";
import { EVENT_BY_KEY } from "@/lib/events";
import { NAV_GROUPS, type NavGroup } from "@/lib/nav";
import { displayTitle, todayJST, upcoming } from "@/lib/schedule";

const TILE_ICON: Record<string, "truck" | "flower" | "box"> = { holiday: "truck", event: "flower", parcel: "box" };
const TILE_ORDER = ["holiday", "event", "parcel"];
const md = (d: string) => d.slice(5).replace("-", "/");

export default function HomePage() {
  const s = useScheduleActions();
  const today = todayJST();
  const all = useMemo(() => upcoming(s.items, today), [s.items, today]);
  const notices = all.filter((n) => !n.done);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const listRef = useRef<HTMLDialogElement>(null);
  const pickerRef = useRef<HTMLDialogElement>(null);
  const [picker, setPicker] = useState<NavGroup | null>(null);
  const [showDone, setShowDone] = useState(false);

  const current = notices[Math.min(index, Math.max(notices.length - 1, 0))];

  // お知らせを7秒ごとに切り替え（マウスを乗せている間は止める）
  useEffect(() => {
    if (paused || notices.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % notices.length), 7000);
    return () => clearInterval(t);
  }, [paused, notices.length]);

  function openPicker(g: NavGroup) {
    setPicker(g);
    pickerRef.current?.showModal();
  }

  const listed = showDone ? all : notices;

  return (
    <div className="page home">
      <h1 className="homeTitle">ホーム</h1>

      <section className="noticeBar" aria-labelledby="noticeHeading" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
        <h2 id="noticeHeading">直近のお知らせ</h2>
        <button type="button" onClick={() => void s.reload()} disabled={s.state === "loading"}>更新</button>
        {current ? (
          <button type="button" className="noticeOpen" onClick={() => listRef.current?.showModal()} key={current.id} title="押すと予定の一覧を開きます">
            <span className="noticeDate">{md(current.date)}{current.endDate !== current.date ? ` ～ ${md(current.endDate)}` : ""}</span>
            <span className="noticeEvent">{EVENT_BY_KEY[current.event].label} · {current.category}</span>
            <strong>{displayTitle(current)}</strong>
            {current.partner && <span className="noticePartner">取引先：{current.partner}</span>}
            {!paused && notices.length > 1 && <span className="noticeProgress" aria-hidden="true" />}
          </button>
        ) : (
          <p className="noticeEmpty">
            {s.state === "loading" ? "お知らせを読み込み中…" : s.state === "error" ? "お知らせを読み込めません。「更新」をお試しください。" : "直近7日間の予定はありません。"}
          </p>
        )}
        {notices.length > 1 && (
          <div className="noticeControls">
            <button type="button" aria-label="前のお知らせ" onClick={() => setIndex((i) => (i - 1 + notices.length) % notices.length)}>‹</button>
            <span>{Math.min(index, notices.length - 1) + 1} / {notices.length}</span>
            <button type="button" aria-label="次のお知らせ" onClick={() => setIndex((i) => (i + 1) % notices.length)}>›</button>
          </div>
        )}
      </section>

      <Link href="/calendar" className="homeTile wide">
        <span className="tileIcon"><Icon name="calendar" /></span>
        <span className="tileText"><strong>運営カレンダー</strong><small>予定を確認・登録</small></span>
        <span className="tileArrow" aria-hidden="true">→</span>
      </Link>
      <div className="homeTiles">
        {TILE_ORDER.map((k) => NAV_GROUPS.find((g) => g.key === k)!).map((g) => (
          <button key={g.key} type="button" className="homeTile" onClick={() => openPicker(g)} aria-haspopup="dialog">
            <span className="tileTop">
              <span className="tileIcon"><Icon name={TILE_ICON[g.key]} /></span>
              <span className="tileArrow" aria-hidden="true">→</span>
            </span>
            <span className="tileText"><strong>{g.title}</strong><small>{g.homeLabel}</small></span>
          </button>
        ))}
      </div>

      {/* お知らせの一覧（ここで完了チェックができる） */}
      <dialog ref={listRef} className="dialog" aria-labelledby="noticeListTitle">
        <div className="dialogForm">
          <header className="dialogHeader">
            <h2 id="noticeListTitle">直近のお知らせ</h2>
            <button type="button" className="iconButton" aria-label="閉じる" onClick={() => listRef.current?.close()}>×</button>
          </header>
          <p className="help">運営カレンダーの予定を、開始7日前から終了日まで表示します。済んだものはチェックを入れてください。</p>
          <label className="checkField small">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
            <span>完了も表示（{all.length - notices.length}）</span>
          </label>
          {s.notice && <p className="alert" role="alert">{s.notice}</p>}
          <div className="scheduleList">
            {listed.map((n) => (
              <ScheduleItem key={n.id} item={n} showDate busy={s.busyId !== null} onToggle={s.toggle} onOpen={(x) => { listRef.current?.close(); s.openEdit(x); }} />
            ))}
            {listed.length === 0 && <p className="status">表示する予定はありません。</p>}
          </div>
          <footer className="dialogFooter">
            <Link href="/calendar" className="textLink">運営カレンダーを開く →</Link>
          </footer>
        </div>
      </dialog>

      {/* タイルから地域・イベントを選ぶ */}
      <dialog ref={pickerRef} className="dialog small" aria-labelledby="pickerTitle" onClose={() => setPicker(null)}>
        <div className="dialogForm">
          <header className="dialogHeader">
            <h2 id="pickerTitle">{picker?.title}</h2>
            <button type="button" className="iconButton" aria-label="閉じる" onClick={() => pickerRef.current?.close()}>×</button>
          </header>
          <p className="help">{picker?.pickerHelp}</p>
          <div className="pickerLinks">
            {picker?.links.map((l) =>
              l.legacy ? (
                <a key={l.href} href={l.href} target="_blank" rel="noopener" onClick={() => pickerRef.current?.close()}>{l.label}<span aria-hidden="true">↗</span></a>
              ) : (
                <Link key={l.href} href={l.href} onClick={() => pickerRef.current?.close()}>{l.label}<span aria-hidden="true">→</span></Link>
              ),
            )}
          </div>
        </div>
      </dialog>

      <ScheduleDialog open={s.dialog} onClose={s.closeDialog} onSave={s.save} onDelete={s.remove} />
    </div>
  );
}
