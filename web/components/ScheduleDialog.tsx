"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CATEGORIES, EVENTS, EVENT_BY_KEY, TITLE_OPTIONAL, type Category, type EventKey } from "@/lib/events";
import { ApiError } from "@/lib/api";
import { displayTitle, formFrom, validateForm, type Schedule, type ScheduleForm } from "@/lib/schedule";

type Props = {
  /** null で閉じる。target が null なら新規追加 */
  open: { target: Schedule | null; defaults?: Partial<ScheduleForm> } | null;
  onClose: () => void;
  onSave: (target: Schedule | null, form: ScheduleForm) => Promise<void>;
  onDelete: (target: Schedule) => Promise<void>;
};

export function ScheduleDialog({ open, onClose, onSave, onDelete }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<ScheduleForm>(() => formFrom(null));
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const target = open?.target ?? null;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open) {
      setForm(formFrom(open.target, open.defaults));
      setStatus("");
      if (!d.open) d.showModal();
    } else if (d.open) d.close();
  }, [open]);

  const set = <K extends keyof ScheduleForm>(k: K, v: ScheduleForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const titleOptional = TITLE_OPTIONAL.includes(form.category);

  async function run(action: () => Promise<void>, doing: string) {
    setBusy(true);
    setStatus(doing);
    try {
      await action();
      setBusy(false);
      onClose();
    } catch (e) {
      setBusy(false);
      setStatus(
        e instanceof ApiError && e.timeout
          ? "応答がありません。保存できている可能性もあるため、再読み込みして確認してください。"
          : e instanceof Error
            ? e.message
            : "保存できませんでした。",
      );
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const err = validateForm(form);
    if (err) return setStatus(err);
    void run(() => onSave(target, form), "保存中…");
  }

  function remove() {
    if (!target || busy) return;
    if (!confirm(`「${displayTitle(target)}」を運営カレンダーから削除しますか？`)) return;
    void run(() => onDelete(target), "削除中…");
  }

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="scheduleDialogTitle"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit} className="dialogForm">
        <header className="dialogHeader">
          <h2 id="scheduleDialogTitle">{target ? "予定を編集" : "予定を追加"}</h2>
          <button type="button" className="iconButton" onClick={onClose} disabled={busy} aria-label="閉じる">×</button>
        </header>

        <fieldset disabled={busy} className="fields">
          <div className="fieldRow">
            <label className="field">
              <span>イベント</span>
              <select value={form.event} onChange={(e) => set("event", e.target.value as EventKey)}>
                {EVENTS.map((ev) => <option key={ev.key} value={ev.key}>{ev.label}</option>)}
              </select>
            </label>
            <label className="field">
              <span>区分</span>
              <select value={form.category} onChange={(e) => set("category", e.target.value as Category)}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <div className="fieldRow">
            <label className="field">
              <span>日付</span>
              <input type="date" required value={form.date} onChange={(e) => set("date", e.target.value)} />
            </label>
            <label className="field">
              <span>終了日 <small>（期間があるときだけ）</small></span>
              <input type="date" min={form.date} value={form.endDate} onChange={(e) => set("endDate", e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>予定名 <small>{titleOptional ? "（任意・空欄でも保存できます）" : "（必須）"}</small></span>
            <input value={form.title} required={!titleOptional} onChange={(e) => set("title", e.target.value)} />
          </label>
          <label className="field">
            <span>取引先・担当</span>
            <input list="partnerOptions" value={form.partner} onChange={(e) => set("partner", e.target.value)} />
            <datalist id="partnerOptions">
              {[...EVENT_BY_KEY[form.event].partners, "その他"].map((p) => <option key={p} value={p} />)}
            </datalist>
          </label>
          <label className="field">
            <span>メモ</span>
            <textarea rows={5} value={form.details} onChange={(e) => set("details", e.target.value)} />
          </label>
          <label className="checkField">
            <input type="checkbox" checked={form.done} onChange={(e) => set("done", e.target.checked)} />
            <span>完了</span>
          </label>
        </fieldset>

        <p className="formStatus" role="status">{status}</p>

        <footer className="dialogFooter">
          {target && <button type="button" className="danger" onClick={remove} disabled={busy}>削除</button>}
          <span className="spacer" />
          <button type="button" onClick={onClose} disabled={busy}>キャンセル</button>
          <button type="submit" className="primary" disabled={busy}>保存</button>
        </footer>
      </form>
    </dialog>
  );
}
