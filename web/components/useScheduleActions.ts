"use client";
// 一覧画面で使う「完了チェック」「編集ダイアログ」の共通処理
import { useState } from "react";
import { useSchedules } from "@/lib/useSchedules";
import type { Schedule, ScheduleForm } from "@/lib/schedule";

export function useScheduleActions() {
  const data = useSchedules();
  const [dialog, setDialog] = useState<{ target: Schedule | null; defaults?: Partial<ScheduleForm> } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  async function toggle(s: Schedule) {
    if (busyId) return;
    setBusyId(s.id);
    setNotice("");
    try {
      await data.toggleDone(s);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "完了の切り替えに失敗しました。");
    } finally {
      setBusyId(null);
    }
  }

  return {
    ...data,
    dialog,
    openNew: (defaults?: Partial<ScheduleForm>) => setDialog({ target: null, defaults }),
    openEdit: (target: Schedule) => setDialog({ target }),
    closeDialog: () => setDialog(null),
    toggle,
    busyId,
    notice,
    dismissNotice: () => setNotice(""),
  };
}
