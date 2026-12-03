"use client";
// 運営カレンダーの予定を読み込み・保存する共通フック（ホームとカレンダーで共用）
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createRow, deleteRow, fetchOrders, updateRow, type OrderRow } from "./api.ts";
import { buildRow, combine, exclusionRow, isUnchanged, seedsFrom, type Schedule, type ScheduleForm, type SeedFile } from "./schedule.ts";

export type LoadState = "loading" | "ready" | "error";

let seedCache: Promise<Schedule[]> | null = null;
function loadSeeds(): Promise<Schedule[]> {
  seedCache ??= fetch("/calendar-seeds.json")
    .then((r) => {
      if (!r.ok) throw new Error("seed");
      return r.json() as Promise<SeedFile>;
    })
    .then(seedsFrom)
    .catch((e) => {
      seedCache = null;
      throw e;
    });
  return seedCache;
}

const CONFLICT = "別の画面で変更されています。閉じて再読み込みしてから、編集し直してください。";

export function useSchedules() {
  const [items, setItems] = useState<Schedule[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const seq = useRef(0);

  const load = useCallback(async () => {
    const token = ++seq.current;
    setState("loading");
    setError("");
    try {
      const [seeds, data] = await Promise.all([loadSeeds(), fetchOrders()]);
      if (token !== seq.current) return;
      setItems(combine(data.rows, seeds));
      setState("ready");
    } catch (e) {
      if (token !== seq.current) return;
      setState("error");
      setError(e instanceof ApiError ? e.message : "初期予定を読み込めません");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** 保存直前に最新データを取り直し、他の画面での変更と衝突していないか確かめる */
  const latestRow = useCallback(async (target: Schedule | null): Promise<OrderRow | undefined> => {
    const fresh = await fetchOrders();
    if (!target) return undefined;
    const latest = fresh.rows.find((r) => String(r.id) === target.id);
    if (!isUnchanged(target.raw, latest)) throw new ApiError(CONFLICT);
    return latest;
  }, []);

  const save = useCallback(
    async (target: Schedule | null, form: ScheduleForm) => {
      const existing = (await latestRow(target)) ?? null;
      const id = target?.id ?? "portal-schedule|" + crypto.randomUUID();
      const row = buildRow(existing, id, form);
      await (existing ? updateRow(row) : createRow(row));
      await load();
    },
    [latestRow, load],
  );

  const remove = useCallback(
    async (target: Schedule) => {
      const existing = await latestRow(target);
      if (!target.raw) {
        // 初期予定：再表示されないよう非表示レコードを残す
        const fresh = await fetchOrders();
        const exId = "portal-schedule-exclusion|" + target.id;
        const old = fresh.rows.find((r) => r.id === exId);
        const ex = exclusionRow(target, exId);
        await (old ? updateRow(ex) : createRow(ex));
      }
      if (existing) await deleteRow(target.id);
      await load();
    },
    [latestRow, load],
  );

  const toggleDone = useCallback(
    async (target: Schedule) => {
      const existing = (await latestRow(target)) ?? null;
      const row = buildRow(existing, target.id, {
        event: target.event,
        date: target.date,
        endDate: target.endDate,
        title: target.title,
        category: target.category,
        partner: target.partner,
        details: target.details,
        done: !target.done,
      });
      await (existing ? updateRow(row) : createRow(row));
      await load();
    },
    [latestRow, load],
  );

  return { items, state, error, reload: load, save, remove, toggleDone };
}
