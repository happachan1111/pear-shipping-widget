"use client";
import { useEffect, useState } from "react";

const ACK_KEY = "tearlum.hold-reminder.ack-date.v1"; // 旧画面と同じキー（どちらで押しても共通）
const REMIND_AT = 17 * 60 + 30;

function nowJST() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date()).map((p) => [p.type, p.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}:${parts.second}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    label: new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "long", day: "numeric", weekday: "short" }).format(new Date()),
  };
}

function readAck(): string {
  try {
    return localStorage.getItem(ACK_KEY) ?? "";
  } catch {
    return "";
  }
}

export function HomeClock() {
  const [now, setNow] = useState<ReturnType<typeof nowJST> | null>(null);
  const [ack, setAck] = useState("");

  useEffect(() => {
    setAck(readAck());
    const tick = () => setNow(nowJST());
    tick();
    const t = setInterval(tick, 1000);
    const onStorage = (e: StorageEvent) => e.key === ACK_KEY && setAck(readAck());
    addEventListener("storage", onStorage);
    return () => {
      clearInterval(t);
      removeEventListener("storage", onStorage);
    };
  }, []);

  const remind = now !== null && now.minutes >= REMIND_AT && ack !== now.day;

  function acknowledge() {
    const day = nowJST().day;
    setAck(day);
    try {
      localStorage.setItem(ACK_KEY, day);
    } catch {
      /* このタブでは覚えている */
    }
  }

  return (
    <>
      <div className="clock" aria-live="off">
        <time className="clockTime">{now?.time ?? "--:--:--"}</time>
        <span className="clockDate">{now?.label ?? ""}</span>
      </div>
      {remind && (
        <div className="reminder" role="alert">
          <div>
            <strong>保留ボタンは押しましたか？</strong>
            <small>17:30の確認 · 実際の操作後に押してください</small>
          </div>
          <button type="button" className="primary" onClick={acknowledge}>押した！</button>
        </div>
      )}
    </>
  );
}
