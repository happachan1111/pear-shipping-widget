"use client";
// 季節イベント1つ分のデータを読み込み・保存・削除する
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createRow, fetchOrders, updateRow, type OrderRow } from "./api.ts";
import { buildEventData, deletedRow, toRow, type EventData, type ItemOf, type Kind, type SeasonalKey, type SeasonalSeeds } from "./seasonal.ts";

let seedCache: Promise<SeasonalSeeds> | null = null;
function loadSeeds() {
  seedCache ??= fetch("/seasonal-seeds.json")
    .then((r) => {
      if (!r.ok) throw new Error("seed");
      return r.json() as Promise<SeasonalSeeds>;
    })
    .catch((e) => {
      seedCache = null;
      throw e;
    });
  return seedCache;
}

const CONFLICT = "別の画面で変更されています。「再読み込み」してから、もう一度操作してください。";
const EMPTY: EventData = { forecasts: [], cards: [], invoices: [] };

export function useSeasonal(event: SeasonalKey) {
  const [data, setData] = useState<EventData>(EMPTY);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const rowsRef = useRef<OrderRow[]>([]);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const token = ++seq.current;
    setState("loading");
    setError("");
    try {
      const [seeds, d] = await Promise.all([loadSeeds(), fetchOrders()]);
      if (token !== seq.current) return;
      rowsRef.current = d.rows;
      setData(buildEventData(d.rows, seeds, event));
      setState("ready");
    } catch (e) {
      if (token !== seq.current) return;
      setState("error");
      setError(e instanceof ApiError ? e.message : "初期データを読み込めません");
    }
  }, [event]);

  useEffect(() => {
    setData(EMPTY);
    void load();
  }, [load]);

  /** 読み込み時から変わっていないか確かめ、最新の行を返す */
  const freshRow = useCallback(async (id: string, isNew: boolean): Promise<OrderRow | undefined> => {
    const latest = (await fetchOrders()).rows.find((r) => String(r.id) === id);
    const seen = rowsRef.current.find((r) => String(r.id) === id);
    if (isNew) {
      if (latest) throw new ApiError(CONFLICT);
      return undefined;
    }
    if (JSON.stringify(latest ?? null) !== JSON.stringify(seen ?? null)) throw new ApiError(CONFLICT);
    return latest;
  }, []);

  const save = useCallback(
    async <K extends Kind>(kind: K, item: ItemOf<K>, isNew: boolean) => {
      const existing = await freshRow(item.id, isNew);
      const row = toRow(kind, item, existing);
      await (existing ? updateRow(row) : createRow(row));
      await load();
    },
    [freshRow, load],
  );

  const remove = useCallback(
    async <K extends Kind>(kind: K, items: ItemOf<K>[]) => {
      let done = 0;
      try {
        for (const item of items) {
          const current = await freshRow(item.id, false);
          const row = deletedRow(kind, item, current);
          await (current ? updateRow(row) : createRow(row));
          done++;
        }
      } finally {
        if (done) await load();
      }
    },
    [freshRow, load],
  );

  return { data, state, error, reload: load, save, remove };
}
