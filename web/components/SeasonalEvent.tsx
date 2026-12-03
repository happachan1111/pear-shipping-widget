"use client";
import { useEffect, useMemo, useState } from "react";
import { EditableTable } from "@/components/EditableTable";
import { useSeasonal } from "@/lib/useSeasonal";
import { SEASONAL_BY_KEY, cardRate, newId, yearsOf, type Card, type Forecast, type Invoice, type SeasonalKey } from "@/lib/seasonal";
import { todayJST } from "@/lib/schedule";
import { legacyPortal } from "@/lib/nav";

const fmt = (n: number) => n.toLocaleString("ja-JP");

/** データがある最新の年（なければ今年） */
function latestYear(items: { year: number }[], fallback: number) {
  return items.reduce((y, x) => (x.year > y ? x.year : y), 0) || fallback;
}

function PartnerChips({ partners, value, onChange }: { partners: string[]; value: string; onChange: (p: string) => void }) {
  if (!partners.length) return null;
  return (
    <div className="chips" role="tablist" aria-label="取引先">
      {partners.map((p) => (
        <button key={p} type="button" role="tab" aria-selected={p === value} className={"chip" + (p === value ? " active" : "")} onClick={() => onChange(p)}>
          {p}
        </button>
      ))}
    </div>
  );
}

function YearSelect({ years, value, onChange }: { years: number[]; value: number; onChange: (y: number) => void }) {
  return (
    <label className="inlineField">
      <span>年</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {years.map((y) => <option key={y} value={y}>{y}年</option>)}
      </select>
    </label>
  );
}

export function SeasonalEvent({ event }: { event: SeasonalKey }) {
  const info = SEASONAL_BY_KEY[event];
  const s = useSeasonal(event);
  const thisYear = Number(todayJST().slice(0, 4));
  const [tab, setTab] = useState<"forecast" | "invoice">("forecast");
  const [dirty, setDirty] = useState({ forecast: false, card: false, invoice: false });
  const anyDirty = dirty.forecast || dirty.card || dirty.invoice;

  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  // ---- 予測・カード ----
  const fcYears = useMemo(() => yearsOf([...s.data.forecasts, ...s.data.cards], thisYear), [s.data, thisYear]);
  const [fcYear, setFcYear] = useState<number | null>(null);
  const forecastYear = fcYear ?? latestYear([...s.data.forecasts, ...s.data.cards], thisYear);
  const fcPartners = useMemo(
    () => [...new Set(s.data.forecasts.filter((f) => f.year === forecastYear).map((f) => f.partner))].sort((a, b) => a.localeCompare(b, "ja")),
    [s.data.forecasts, forecastYear],
  );
  const [fcPartner, setFcPartner] = useState("");
  const forecastPartner = fcPartners.includes(fcPartner) ? fcPartner : fcPartners[0] ?? "";
  const forecasts = s.data.forecasts
    .filter((f) => f.year === forecastYear && (!forecastPartner || f.partner === forecastPartner))
    .sort((a, b) => a.item.localeCompare(b.item, "ja", { numeric: true }));

  const cdPartners = useMemo(
    () => [...new Set(s.data.cards.filter((c) => c.year === forecastYear).map((c) => c.partner))].sort((a, b) => a.localeCompare(b, "ja")),
    [s.data.cards, forecastYear],
  );
  const [cdPartner, setCdPartner] = useState("");
  const cardPartner = cdPartners.includes(cdPartner) ? cdPartner : cdPartners[0] ?? "";
  const cards = s.data.cards
    .filter((c) => c.year === forecastYear && (!cardPartner || c.partner === cardPartner))
    .sort((a, b) => a.item.localeCompare(b.item, "ja", { numeric: true }));

  // ---- 伝票発行 ----
  const ivYears = useMemo(() => yearsOf(s.data.invoices, thisYear), [s.data.invoices, thisYear]);
  const [ivYear, setIvYear] = useState<number | null>(null);
  const invoiceYear = ivYear ?? latestYear(s.data.invoices, thisYear);
  const [ivPartner, setIvPartner] = useState(info.invoicePartners[0]);
  const invoicePartner = info.invoicePartners.includes(ivPartner) ? ivPartner : info.invoicePartners[0];
  const invoices = s.data.invoices
    .filter((v) => v.year === invoiceYear && v.partner === invoicePartner)
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.searchKey.localeCompare(a.searchKey, "ja", { numeric: true }));

  // イベントを切り替えたら選択をリセット
  useEffect(() => {
    setFcYear(null);
    setIvYear(null);
    setFcPartner("");
    setCdPartner("");
    setIvPartner(SEASONAL_BY_KEY[event].invoicePartners[0]);
  }, [event]);

  const locked = s.state !== "ready";

  return (
    <div className="page seasonal">
      <header className="pageHeader">
        <div>
          <p className="eyebrow small">季節イベント</p>
          <h1>{info.label}</h1>
          <p className="lead">業務情報や作業をここから確認できます。</p>
        </div>
        <div className="actions">
          <button type="button" onClick={() => (!anyDirty || confirm("未保存の変更があります。破棄して再読み込みしますか？")) && void s.reload()} disabled={s.state === "loading"}>
            再読み込み
          </button>
        </div>
      </header>

      <div>
        <p className="eyebrow small">作業メニュー</p>
        <h2 className="sectionTitle">作業を開く</h2>
      </div>
      <div className="workMenu" role="tablist" aria-label="作業">
        <button type="button" role="tab" className="workCard" aria-selected={tab === "forecast"} onClick={() => setTab("forecast")}>
          <strong>予測・カード →</strong>
          <small>出荷の予測やカードを確認</small>
        </button>
        <button type="button" role="tab" className="workCard" aria-selected={tab === "invoice"} onClick={() => setTab("invoice")}>
          <strong>伝票発行 →</strong>
          <small>伝票の発行画面を開く</small>
        </button>
        <a className="workCard" href={legacyPortal(event)} target="_blank" rel="noopener">
          <strong>業務情報 ↗</strong>
          <small>作業・注意点、キャンセル対応、問い合わせ（旧画面）</small>
        </a>
      </div>

      <p className={"status" + (s.state === "error" ? " error" : "")} role="status">
        {s.state === "loading" && "共有データを読み込んでいます…"}
        {s.state === "error" && `${s.error}。「再読み込み」をお試しください。`}
      </p>

      {tab === "forecast" ? (
        <>
          <section className="card">
            <header className="cardHeader">
              <div>
                <h2>アイテム別予測</h2>
                <p className="help">変更した行は色が付きます。行ごとに「保存」を押してください。</p>
              </div>
              <YearSelect years={fcYears} value={forecastYear} onChange={setFcYear} />
            </header>
            <PartnerChips partners={fcPartners} value={forecastPartner} onChange={setFcPartner} />
            <EditableTable<Forecast>
              rows={forecasts}
              disabled={locked}
              onDirtyChange={(d) => setDirty((x) => (x.forecast === d ? x : { ...x, forecast: d }))}
              columns={[
                { key: "partner", label: "取引先", required: true, width: "9em" },
                { key: "item", label: "商品名", required: true },
                { key: "price", label: "販売価格", type: "number", width: "7em" },
                { key: "forecast", label: "受注予測", type: "number", width: "7em" },
                { key: "note", label: "メモ" },
              ]}
              makeNew={() => ({ id: newId("forecast", event, forecastYear), eventKey: event, year: forecastYear, partner: forecastPartner, item: "", forecast: 0, note: "" })}
              onSave={(row, isNew) => s.save("forecast", row, isNew)}
              onDelete={(rows) => s.remove("forecast", rows)}
              emptyText={s.state === "ready" ? "この年の予測データはまだありません。「行を追加」から入力できます。" : ""}
              footer={(rows) => (
                <tr>
                  <td />
                  <td colSpan={3} className="totalLabel">合計（{rows.length}品目）</td>
                  <td className="num total">{fmt(rows.reduce((n, r) => n + (Number(r.forecast) || 0), 0))}</td>
                  <td colSpan={2} />
                </tr>
              )}
            />
          </section>

          <section className="card">
            <header className="cardHeader">
              <div>
                <h2>カード同梱率</h2>
                <p className="help">全体数・カードあり・カードなしから同梱率を計算します（{forecastYear}年）。</p>
              </div>
            </header>
            <PartnerChips partners={cdPartners} value={cardPartner} onChange={setCdPartner} />
            <EditableTable<Card>
              rows={cards}
              disabled={locked}
              onDirtyChange={(d) => setDirty((x) => (x.card === d ? x : { ...x, card: d }))}
              columns={[
                { key: "partner", label: "取引先", required: true, width: "9em" },
                { key: "item", label: "商品名", required: true },
                { key: "total", label: "全体数", type: "number", width: "7em" },
                { key: "included", label: "カードあり", type: "number", width: "7em" },
                { key: "excluded", label: "カードなし", type: "number", width: "7em" },
                { key: "id", label: "同梱率", width: "6em", render: (r) => <span className="rate">{cardRate(r)}%</span> },
              ]}
              makeNew={() => ({ id: newId("card", event, forecastYear), eventKey: event, year: forecastYear, partner: cardPartner || "全体", item: "", total: 0, included: 0, excluded: 0 })}
              onSave={(row, isNew) => s.save("card", row, isNew)}
              onDelete={(rows) => s.remove("card", rows)}
              emptyText={s.state === "ready" ? "この年のカード同梱率はまだありません。" : ""}
            />
          </section>
        </>
      ) : (
        <section className="card">
          <header className="cardHeader">
            <div>
              <h2>伝票発行クラウド</h2>
              <p className="help">発行日の新しい順です。発行日・検索キータイトル・検索キー1は必須です。</p>
            </div>
            <YearSelect years={ivYears} value={invoiceYear} onChange={setIvYear} />
          </header>
          <PartnerChips partners={info.invoicePartners} value={invoicePartner} onChange={setIvPartner} />
          <EditableTable<Invoice>
            rows={invoices}
            disabled={locked}
            onDirtyChange={(d) => setDirty((x) => (x.invoice === d ? x : { ...x, invoice: d }))}
            columns={[
              { key: "issueDate", label: "発行日", type: "date", required: true, width: "10em" },
              { key: "orderMemo", label: "受注メモ" },
              { key: "searchTitle", label: "検索キータイトル", required: true, width: "10em" },
              { key: "searchKey", label: "検索キー1", required: true, width: "6em" },
              { key: "count", label: "件数", type: "number", width: "6em" },
              { key: "shippingDate", label: "出荷日", width: "8em" },
            ]}
            makeNew={() => ({ id: newId("invoice", event, invoiceYear), eventKey: event, year: invoiceYear, partner: invoicePartner, issueDate: todayJST(), orderMemo: "", searchTitle: "", searchKey: "", count: 0, shippingDate: "" })}
            onSave={(row, isNew) => s.save("invoice", row, isNew)}
            onDelete={(rows) => s.remove("invoice", rows)}
            emptyText={s.state === "ready" ? "この年・取引先の伝票はありません。「行を追加」から入力できます。" : ""}
            footer={(rows) => (
              <tr>
                <td />
                <td colSpan={4} className="totalLabel">合計（{rows.length}件の発行）</td>
                <td className="num total">{fmt(rows.reduce((n, r) => n + (Number(r.count) || 0), 0))}</td>
                <td colSpan={2} />
              </tr>
            )}
          />
        </section>
      )}
    </div>
  );
}
