"""旧・季節イベント画面のコードに埋め込まれた初期データを取り出し、web/public/seasonal-seeds.json に書き出す。

使い方（リポジトリ直下で）:  python3 web/scripts/extract-seasonal-seeds.py
旧画面と同じデータだけを含める（旧画面が今も読み込んでいるファイルのみ）。
"""
import base64, gzip, json, re, datetime, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
MD = ROOT / "mothers-day"
OUT = ROOT / "web" / "public" / "seasonal-seeds.json"


def blob(path: str) -> object:
    s = (MD / path).read_text(encoding="utf-8")
    b = "".join(re.findall(r"'(H4sI[A-Za-z0-9+/=]+)'", s))
    return json.loads(gzip.decompress(base64.b64decode(b)))


def ship_date(v) -> str:
    """Excel のシリアル値（例 44965）を「2月8日」の形に直す。それ以外はそのまま。"""
    raw = str(v if v is not None else "").strip()
    if re.fullmatch(r"\d{5}(?:\.\d+)?", raw):
        d = datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(raw)))
        return f"{d.month}月{d.day}日"
    return raw


def invoice(x: dict) -> dict:
    return {
        "id": str(x["id"]), "eventKey": x["eventKey"], "year": int(x["year"]), "partner": x.get("partner", ""),
        "issueDate": x.get("issueDate", ""), "orderMemo": x.get("orderMemo", ""), "searchTitle": x.get("searchTitle", ""),
        "searchKey": str(x.get("searchKey", "")), "count": int(float(x.get("count") or 0)), "shippingDate": ship_date(x.get("shippingDate")),
    }


# 2025年の伝票（配列形式で圧縮）— invoice-history-v24-loader.js と同じ展開
s = (MD / "invoice-history-v24-1.js").read_text(encoding="utf-8") + (MD / "invoice-history-v24-2.js").read_text(encoding="utf-8")
hist = json.loads(gzip.decompress(base64.b64decode("".join(re.findall(r"'([A-Za-z0-9+/=]+)'", s)))))
E = ["mother", "father", "aged", "valentine", "white"]
P = ["福田屋", "坂根屋", "別所かまぼこ", "山芳海産", "シーライフ"]
h34 = [dict(id=f"invoice-history-v24-{i}", eventKey=E[x[0]], year=2025, partner=P[x[1]], issueDate=x[2], orderMemo=x[3],
            searchTitle=x[4], searchKey=x[5], count=x[6], shippingDate=x[7]) for i, x in enumerate(hist)]

father_ops = blob("father-ops-v34.js")
invoices = [
    *[x for x in h34 if x["eventKey"] in ("mother", "father", "aged")],  # switch-delete-v112.js の localInvoices34
    *blob("valentine-import-v30.js"),
    *blob("white-import-v31.js"),
    *blob("father-import-v33.js"),
    *blob("aged-invoice-delete-v112.js"),
]

excel = json.loads(re.search(r"const EXCEL_FORECASTS_2026=(\{.*?\});", (MD / "forecast-excel-delete-v112.js").read_text(encoding="utf-8"), re.S).group(1))
forecasts = [*father_ops["forecasts"], *[x for v in excel.values() for x in v]]


def forecast(x: dict) -> dict:
    out = {"id": str(x["id"]), "eventKey": x["eventKey"], "year": int(x["year"]), "partner": x["partner"], "item": x["item"],
           "forecast": int(float(x.get("forecast") or 0)), "note": x.get("note", "")}
    if x.get("price") is not None:
        out["price"] = int(float(x["price"]))
    return out


def card(x: dict) -> dict:
    inc, exc = int(x.get("included") or 0), int(x.get("excluded") or 0)
    return {"id": str(x["id"]), "eventKey": x["eventKey"], "year": int(x["year"]), "partner": x.get("partner", "全体"),
            "item": x.get("item", "全体"), "total": int(x.get("total") or inc + exc), "included": inc, "excluded": exc}


def dedupe(items):
    seen, out = set(), []
    for x in items:
        if x["id"] not in seen:
            seen.add(x["id"]); out.append(x)
    return out


data = {
    "invoices": dedupe(invoice(x) for x in invoices),
    "forecasts": dedupe(forecast(x) for x in forecasts),
    "cards": dedupe(card(x) for x in father_ops["cards"]),
}
OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print({k: len(v) for k, v in data.items()}, "→", OUT.relative_to(ROOT))
