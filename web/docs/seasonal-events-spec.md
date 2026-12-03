# 季節イベント（母の日・父の日・敬老の日・バレンタイン・ホワイトデー）移植メモ

旧画面：`mothers-day/v84.html` → iframe で `index.html`（app-v7-*）を開き、約30個の修正パッチ（`*-vNN.js`）を後から順番に読み込んで上書きしている。
ポータル内では「予測・カード」「伝票発行クラウド」の2タブだけを表示（スケジュールタブは運営カレンダーに統合済みで非表示）。

## データ（すべて共有の `/orders/rows`。保存先は変えない）

| record_type | 内容 | 主な memo 項目 | 列の使い方 |
| --- | --- | --- | --- |
| `event_forecast` | アイテム別予測 | eventKey, year, partner, item, forecast, note（Excel版は price も） | partner=`アイテム別予測:{イベント名}:{取引先}:{アイテム}`, ship_count=forecast |
| `event_card_rate` | カード同梱率 | eventKey, year, partner, item, total, included, excluded | date=`{year}-01-01`, order_count=included, ship_count=excluded |
| `event_invoice_cloud` | 伝票発行クラウド | eventKey, year, partner, issueDate, orderMemo, searchTitle, searchKey, count, shippingDate | date=issueDate, order_count=count |
| `seasonal_deleted_v1` | 初期データの削除記録 | deletedInfo: { kind, key } | 初期データを再表示させないための記録 |

### 削除記録のキー（seasonal-delete-support-v112.js）
- 伝票：`JSON.stringify([eventKey, year, partner, issueDate, searchTitle, searchKey])`
- 予測・カード：`JSON.stringify([eventKey, year, partner, item])`
- 同じIDの削除記録がある、または同じキーの削除記録がある初期データは表示しない。共有データに同じIDの行があれば共有データを優先。

## コードに埋め込まれた初期データ（新版では JSON ファイルに切り出す）
| 出どころ | 件数 | 内容 |
| --- | --- | --- |
| invoice-history-v24-1/2.js（gzip+base64、配列形式） | 343 | 2025年の伝票（イベント番号・取引先番号で圧縮。E=[mother,father,aged,valentine,white], P=[福田屋,坂根屋,別所かまぼこ,山芳海産,シーライフ]、id=`invoice-history-v24-{i}`） |
| invoice-seeds-v7-1〜4.js（INVOICE_SEEDS） | 母の日2026 | 伝票 |
| valentine-import-v30.js | 117 | バレンタイン伝票 |
| white-import-v31.js | 148 | ホワイトデー伝票 |
| father-import-v33.js | 79 | 父の日2026伝票 |
| father-ops-v34.js | 予定18・予測45・カード5 | 父の日（予定は運営カレンダーの初期予定と同じ） |
| aged-invoice-delete-v112.js | 56 | 敬老の日2026伝票 |
| aged-ops-v37.js / valentine-white-ops-v39.js | 予定など | 敬老・バレホワの初期データ |
| forecast-excel-delete-v112.js（EXCEL_FORECASTS_2026） | 2026年予測 | Excel 形式の予測表（price 付き） |
| app-v7-core.js | 母の日の予定8・予測4・カード1 | 旧版は読み込み時に自動で POST していた（新版では自動登録しない） |

### 注意
- shippingDate に Excel のシリアル値（例 `44965`）が入っている行がある → 表示時に日付へ変換（year-rollover-v64.js の shipDate64 と同じ：1899-12-30 起点）。
- count が文字列の行がある → 数値に変換。

## 画面
- 共通：上部でイベント切替、年の選択。
- 予測・カード：取引先で絞り込み、アイテム別予測の表（Excel風にその場で編集、手動保存 manual-save-v113.js）、カード同梱率（total / included / excluded と同梱率%）、行ごとのコメント（event-comments-v51.js）、一括削除（seasonal-bulk-delete-v112.js）。
- 伝票発行クラウド：取引先タブ（母:福田屋/坂根屋/日比谷花壇、父:別所かまぼこ/山芳海産/シーライフ、敬老・バレ・ホワイト:福田屋/坂根屋）、発行日の新しい順の表、行追加・編集・削除。既定の年：母2025・父2026・敬老2025・バレ2026・ホワイト2026（旧版の値。新版では「データがある最新の年」にする予定）。
