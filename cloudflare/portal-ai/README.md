# ポータルAI（Cloudflare Worker）の設定手順

ポータルの「AIに聞く」から届いた質問に、使い方ガイド・業務情報・最新の共有データ（長期休暇・運営カレンダー・業務情報の更新分）を添えて、AIが答えます。
AIは **Claude（Anthropic）** と **ChatGPT（OpenAI）** のどちらでも使えます。設定の `AI_PROVIDER` で切り替えます。

## 1. AIのAPIキーを用意する（ChatGPT を使う場合）
1. OpenAI の Platform（platform.openai.com）に、会社のアカウントでログインします。ChatGPT のビジネスプランとは、別の申し込み・別の請求です。
2. 「Billing」でクレジットを購入します（前払い）。使うたびに残高から減り、残高がなくなるとAIは止まります。
3. **購入時の「Use auto-reload（自動チャージ）」は必ずオフにしてください。** 最初からオンになっています。オフにすれば、買った額がそのまま上限になります。
4. 「API keys」でキーを作り、控えます（あとで Worker のシークレットに入れます）。
5. 使うモデル名を、OpenAI の管理画面（Models）で確認して控えます。

Claude を使う場合は、Anthropic の Console（console.anthropic.com）で同じように支払い設定とAPIキーを用意し、`AI_PROVIDER` を `anthropic` にします。

## 2. Worker を作る
1. Cloudflare のダッシュボード →「Workers & Pages」→「作成」→「Worker を作成」
2. 名前を **`portal-ai`** にして作成します。ポータルは `https://portal-ai.sasaki-8ef.workers.dev` を呼びます。別の名前にした場合は、`portal/ai-chat.js` の先頭の URL も合わせてください。
3. 「コードを編集」で、このフォルダの `worker.js` の中身をすべて貼り付けて「デプロイ」します。

## 3. 設定（Worker →「設定」→「変数とシークレット」）
| 名前 | 種類 | 値の例 |
| --- | --- | --- |
| `PORTAL_AI_PASSCODE` | シークレット | 社内で共有する合言葉（推測されにくいもの） |
| `ALLOWED_ORIGINS` | テキスト | `https://happachan1111.github.io,https://pear-shipping-preview.pages.dev` |
| `SITE_BASE` | テキスト | `https://happachan1111.github.io/pear-shipping-widget/` |
| `DATA_API` | テキスト | `https://flat-disk-51b0.sasaki-8ef.workers.dev` |
| `AI_PROVIDER` | テキスト | `openai`（ChatGPT）または `anthropic`（Claude） |
| `ANTHROPIC_API_KEY` | シークレット | Claude を使う場合のAPIキー |
| `OPENAI_API_KEY` | シークレット | ChatGPT を使う場合のAPIキー |
| `MODEL` | テキスト | Claude は省略可（`claude-sonnet-5-5`）。ChatGPT は必須（使うモデル名） |
| `MONTHLY_LIMIT` | テキスト | 1か月に答える質問の上限（回）。例：`300`。省略時は300 |

Cloudflare Pages のプレビューなど、別の URL でも使う場合は `ALLOWED_ORIGINS` に追加してください。

### 月の上限を数えるためのデータベースをつなぐ
Worker →「設定」→「バインディング」→「D1 データベース」で、変数名 **`DB`**、データベース **`pear_deadline_db`** を追加します。
- 今月の質問回数を、新しい表 `portal_ai_usage` に記録します。ポータルの既存のデータには触れません。
- `MONTHLY_LIMIT` の回数に達すると、その月は「今月の上限に達しました」と表示して、AIに送らずに止めます。翌月1日（日本時間）に戻ります。
- つながっていない場合は回数の上限が効きません。API の残高と、1時間あたりの制限だけが効きます。

## 4. 動作確認
ポータルの右下の「AIに聞く」を押し、合言葉を入れて「カナールの年末年始は？」などと聞きます。
- 「合言葉が違います」→ `PORTAL_AI_PASSCODE` と入力した合言葉を確認
- 「このサイトからは利用できません」→ `ALLOWED_ORIGINS` に今のサイトの URL があるか確認
- 「AIの設定がまだです」→ APIキー（と ChatGPT の場合は `MODEL`）を確認

## 費用の上限（二重の安全策）
1. **API側**：前払いのクレジットだけを使い、自動チャージはオフにします。残高を超えて請求されることはありません。
2. **ポータル側**：`MONTHLY_LIMIT` で月の質問回数を制限します。画面に「今月の残り◯回」と表示されます。
3. 1時間に40回を超えると、一時的に止まります。

## 安全のために
- APIキーは Worker のシークレットにだけ置きます。リポジトリ（公開）や画面には書かないでください。
- 今のポータルはログインなしで開けるため、合言葉はあくまで簡易的な鍵です。より安全にするには、Cloudflare Access で社員のメールアドレスだけが入れるようにしてください。
- AIの回答は、元の画面（業務情報・長期休暇の表など）で確認してから使ってください。お客様の個人情報は入力しないでください。
- 費用を抑えるため、Claude では変わらない資料（使い方ガイド・業務情報）にプロンプトキャッシュを使っています。

## キャラクター（ふーか／ふーた）

- いつもの案内役は **ふーか**（SNSと映えが大好きな白ウサギ・鳥取担当）。
- 「困ったら聞いてね」ボタンを押すたびに（会話の途中でなければ）、約1/4の確率でレアキャラの **ふーた**（通販が好きなおっとりシロイルカ・島根担当）が来ます。
- 出る確率は `portal/ai-chat.js` の `RARE_RATE`、性格・話し方は `worker.js` の `PERSONAS` で変えられます。
- ポータルのURLの末尾に `?ai=fuuta`（または `?ai=fuuka`）を付けると、確認用にそのキャラを必ず呼び出せます。
- キャラクターの画像は `portal/ai-chars/`（社内で描いたイラストを切り抜いたもの）。
- お客様向けの文面には、キャラクターの口調も絵文字も入れません（丁寧な敬語のまま）。
