"use client";
// その場で編集できる表。行ごとに「保存」、チェックした行をまとめて「削除」。
import { useEffect, useMemo, useState, type ReactNode } from "react";

export type Column<T> = {
  key: keyof T & string;
  label: string;
  type?: "text" | "number" | "date";
  required?: boolean;
  width?: string;
  /** 入力欄ではなく計算結果などを表示する */
  render?: (row: T) => ReactNode;
};

type Props<T extends { id: string; seed?: boolean }> = {
  rows: T[];
  columns: Column<T>[];
  makeNew: () => T;
  onSave: (row: T, isNew: boolean) => Promise<void>;
  onDelete: (rows: T[]) => Promise<void>;
  emptyText: string;
  addLabel?: string;
  footer?: (rows: T[]) => ReactNode;
  disabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
};

export function EditableTable<T extends { id: string; seed?: boolean }>({
  rows, columns, makeNew, onSave, onDelete, emptyText, addLabel = "＋ 行を追加", footer, disabled, onDirtyChange,
}: Props<T>) {
  const [drafts, setDrafts] = useState<Record<string, T>>({});
  const [added, setAdded] = useState<T[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  // 表示する行が入れ替わったら（年・取引先の切り替えや削除のあと）選択を外す
  const rowKey = rows.map((r) => r.id).join("\n");
  useEffect(() => {
    setChecked(new Set());
  }, [rowKey]);

  const dirtyIds = useMemo(() => new Set([...Object.keys(drafts), ...added.map((a) => a.id)]), [drafts, added]);
  useEffect(() => onDirtyChange?.(dirtyIds.size > 0), [dirtyIds, onDirtyChange]);

  const all = [...rows.map((r) => drafts[r.id] ?? r), ...added];

  function edit(row: T, key: keyof T, raw: string, type: Column<T>["type"]) {
    const value = type === "number" ? (raw === "" ? 0 : Math.max(0, Number(raw) || 0)) : raw;
    const next = { ...row, [key]: value } as T;
    if (added.some((a) => a.id === row.id)) setAdded((list) => list.map((a) => (a.id === row.id ? next : a)));
    else setDrafts((d) => ({ ...d, [row.id]: next }));
  }

  function missing(row: T) {
    return columns.filter((c) => c.required && !String(row[c.key] ?? "").trim()).map((c) => c.label);
  }

  async function save(row: T) {
    const lack = missing(row);
    if (lack.length) return setMessage({ text: `${lack.join("・")}を入力してください。`, error: true });
    const isNew = added.some((a) => a.id === row.id);
    setBusy(true);
    setMessage({ text: "保存中…" });
    try {
      await onSave(row, isNew);
      if (isNew) setAdded((list) => list.filter((a) => a.id !== row.id));
      else setDrafts(({ [row.id]: _done, ...rest }) => rest as Record<string, T>);
      setMessage({ text: "保存しました。" });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "保存できませんでした。", error: true });
    } finally {
      setBusy(false);
    }
  }

  function cancel(row: T) {
    if (added.some((a) => a.id === row.id)) setAdded((list) => list.filter((a) => a.id !== row.id));
    else setDrafts(({ [row.id]: _x, ...rest }) => rest as Record<string, T>);
  }

  async function removeChecked() {
    const targets = rows.filter((r) => checked.has(r.id));
    if (!targets.length) return;
    if (targets.some((t) => drafts[t.id])) return setMessage({ text: "未保存の変更がある行は、保存か取り消しをしてから削除してください。", error: true });
    if (!confirm(`${targets.length}件を削除しますか？\n削除すると他の担当者の画面にも反映されます。`)) return;
    setBusy(true);
    setMessage({ text: "削除中…" });
    try {
      await onDelete(targets);
      setMessage({ text: `${targets.length}件を削除しました。` });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "削除できませんでした。", error: true });
    } finally {
      setBusy(false);
    }
  }

  const lock = busy || disabled;
  const savedRows = rows.length;

  return (
    <div className="tableBlock">
      <div className="tableTools">
        <button type="button" onClick={() => setAdded((l) => [...l, makeNew()])} disabled={lock}>{addLabel}</button>
        <button type="button" className="danger" onClick={() => void removeChecked()} disabled={lock || checked.size === 0}>
          選んだ行を削除{checked.size ? `（${checked.size}）` : ""}
        </button>
        {message && <span className={"tableMessage" + (message.error ? " error" : "")} role="status">{message.text}</span>}
      </div>

      <div className="tableScroll">
        <table className="editTable">
          <thead>
            <tr>
              <th className="checkCol">
                <input
                  type="checkbox"
                  aria-label="すべて選ぶ"
                  checked={savedRows > 0 && checked.size === savedRows}
                  onChange={(e) => setChecked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
                  disabled={lock || savedRows === 0}
                />
              </th>
              {columns.map((c) => <th key={c.key} style={{ width: c.width }}>{c.label}{c.required ? <span className="req">*</span> : null}</th>)}
              <th className="opCol">操作</th>
            </tr>
          </thead>
          <tbody>
            {all.map((row) => {
              const isNew = added.some((a) => a.id === row.id);
              const dirty = dirtyIds.has(row.id);
              return (
                <tr key={row.id} className={dirty ? "dirty" : undefined}>
                  <td className="checkCol">
                    {!isNew && (
                      <input
                        type="checkbox"
                        aria-label="この行を選ぶ"
                        checked={checked.has(row.id)}
                        disabled={lock}
                        onChange={(e) =>
                          setChecked((s) => {
                            const n = new Set(s);
                            if (e.target.checked) n.add(row.id);
                            else n.delete(row.id);
                            return n;
                          })
                        }
                      />
                    )}
                  </td>
                  {columns.map((c) => (
                    <td key={c.key} className={c.type === "number" ? "num" : undefined}>
                      {c.render ? (
                        c.render(row)
                      ) : (
                        <input
                          type={c.type ?? "text"}
                          inputMode={c.type === "number" ? "numeric" : undefined}
                          min={c.type === "number" ? 0 : undefined}
                          value={String(row[c.key] ?? "")}
                          onChange={(e) => edit(row, c.key, e.target.value, c.type)}
                          aria-label={c.label}
                          disabled={lock}
                          className={c.required && dirty && !String(row[c.key] ?? "").trim() ? "invalid" : undefined}
                        />
                      )}
                    </td>
                  ))}
                  <td className="opCol">
                    {dirty ? (
                      <span className="rowOps">
                        <button type="button" className="primary" onClick={() => void save(row)} disabled={lock}>保存</button>
                        <button type="button" onClick={() => cancel(row)} disabled={lock}>取消</button>
                      </span>
                    ) : row.seed ? (
                      <span className="seedTag" title="過去データから取り込んだ行です。編集して保存すると共有データになります">取込</span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {footer && all.length > 0 && <tfoot>{footer(all)}</tfoot>}
        </table>
      </div>
      {all.length === 0 && <p className="status">{emptyText}</p>}
    </div>
  );
}
