# ポータルAI（Cloudflare Worker）の設定手順

ポータルの「AIに聞く」から届いた質問に、使い方ガイド・業務情報・最新の共有データ（長期休暇・運営カレンダー・業務情報の更新分）を添えて、AIが答えます。
AIは **Claude（Anthropic）** と **ChatGPT（OpenAI）** のどちらでも使えます。設定の `AI_PROVIDER` で切り替えます。

## 1. AIのAPIキーを用意する（どちらか一方）
- **Claude を使う場合**：Anthropic の Console（console.anthropic.com）で登録して支払い方法を設定し、APIキーを作る
- **ChatGPT を使う場合**：OpenAI の Platform（platform.openai.com）で登録して支払い方法を設定し、APIキーを作る。使うモデル名も控えておく

ChatGPT の月額プラン（Plus など）では使えません。API の登録が別に必要です。
**利用料の上限（月の上限額）を必ず設定してください。**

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
| `AI_PROVIDER` | テキスト | `anthropic`（Claude）または `openai`（ChatGPT） |
| `ANTHROPIC_API_KEY` | シークレット | Claude を使う場合のAPIキー |
| `OPENAI_API_KEY` | シークレット | ChatGPT を使う場合のAPIキー |
| `MODEL` | テキスト | Claude は省略可（`claude-sonnet-5-5`）。ChatGPT は必須（使うモデル名） |

Cloudflare Pages のプレビューなど、別の URL でも使う場合は `ALLOWED_ORIGINS` に追加してください。

## 4. 動作確認
ポータルの右下の「AIに聞く」を押し、合言葉を入れて「カナールの年末年始は？」などと聞きます。
- 「合言葉が違います」→ `PORTAL_AI_PASSCODE` と入力した合言葉を確認
- 「このサイトからは利用できません」→ `ALLOWED_ORIGINS` に今のサイトの URL があるか確認
- 「AIの設定がまだです」→ APIキー（と ChatGPT の場合は `MODEL`）を確認

## 安全のために
- APIキーは Worker のシークレットにだけ置きます。リポジトリ（公開）や画面には書かないでください。
- 今のポータルはログインなしで開けるため、合言葉はあくまで簡易的な鍵です。より安全にするには、Cloudflare Access で社員のメールアドレスだけが入れるようにしてください。
- AIの回答は、元の画面（業務情報・長期休暇の表など）で確認してから使ってください。お客様の個人情報は入力しないでください。
- 費用を抑えるため、Claude では変わらない資料（使い方ガイド・業務情報）にプロンプトキャッシュを使っています。
