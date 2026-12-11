// ティアラムポータルAI・通知（Cloudflare Worker）
// ・/chat … ポータルAI（ふーか・ふーた）
// ・/push/… と定期実行（cron）… 共有データ・ポータルの更新を5分ごとに調べ、変更をパソコンやスマホに通知する
//   定期実行は Worker →「設定」→「トリガー」→「Cron トリガー」に * * * * *（1分ごと）か */5 * * * * を追加。ポータルで保存した直後にも /push/kick で即座に調べる。通知の鍵は初回に自動で作って D1 に保存する
// 画面（portal/ai-chat.js）からの質問を受け、ポータルの使い方ガイド・業務情報・最新の共有データを添えてAIに渡す。
// 標準は Cloudflare Workers AI の無料枠（APIキー不要）。Claude・ChatGPT の APIキーを設定すればそちらに切り替えられる。
// APIキーはこの Worker の秘密の設定にだけ置き、画面やリポジトリには出さない。
//
// 必要な設定（Cloudflare の Worker → 設定 → 変数とシークレット）
//   PORTAL_AI_PASSCODE  … 社内向けの合言葉（シークレット）。画面で入力した合言葉と一致したときだけ答える
//   AI（Workers AI のバインド）… 無料枠で使うとき必要。「AI」という名前でつなぐ
//   DB（D1 のバインド） … 利用回数を数える。pear_deadline_db を「DB」という名前でつなぐ（新しい表 portal_ai_usage を作るだけで既存データには触れない）
//   ── ここから下は省略可 ──
//   ALLOWED_ORIGINS     … 呼び出しを許可するサイト（カンマ区切り）。省略時は GitHub Pages と Cloudflare Pages のプレビュー
//   SITE_BASE           … 使い方ガイドなどを読み込むポータルの場所。省略時 https://happachan1111.github.io/pear-shipping-widget/
//   DATA_API            … 共有データの Worker。省略時 https://flat-disk-51b0.sasaki-8ef.workers.dev
//   AI_PROVIDER         … 使うAI。workers（無料枠）／anthropic（Claude）／openai（ChatGPT）。省略時は APIキーがあればそれ、なければ workers
//   DAILY_LIMIT         … 無料枠で1日に答える質問の上限（回）。省略時 20（無料枠 1日10,000 Neurons に収まる目安）
//   ANTHROPIC_API_KEY   … AI_PROVIDER=anthropic のとき必要
//   OPENAI_API_KEY      … AI_PROVIDER=openai のとき必要（シークレット）
//   MONTHLY_LIMIT       … Claude・ChatGPT で1か月に答える質問の上限（回）。省略時 300。0 なら止める
//   DROPBOX_APP_KEY / DROPBOX_APP_SECRET … Dropbox 連携（シークレット）。設定後 /dropbox/connect?pass=合言葉 を開いて許可する
//   DROPBOX_FOLDERS     … ポータルから見せる Dropbox のフォルダ（カンマ区切り。例 /商品画像,/取引先資料）。空なら Dropbox 全体
//   MODEL               … 使うモデル名。workers は省略時 @cf/google/gemma-4-26b-a4b-it、anthropic は省略時 claude-sonnet-5-5、openai は必須

const DEFAULT_MODEL = 'claude-sonnet-5-5';
const DEFAULT_WORKERS_MODEL = '@cf/google/gemma-4-26b-a4b-it'; // Workers Free で使える・日本語が得意
const DEFAULT_DAILY_LIMIT = 20;
const DEFAULTS = {
  ALLOWED_ORIGINS: 'https://happachan1111.github.io,https://pear-shipping-preview.pages.dev',
  SITE_BASE: 'https://happachan1111.github.io/pear-shipping-widget/',
  DATA_API: 'https://flat-disk-51b0.sasaki-8ef.workers.dev'
};
const conf = (env, k) => String(env[k] || DEFAULTS[k] || '');
const MAX_HISTORY = 12;          // 送る会話の往復の上限
const MAX_QUESTION = 2000;       // 1回の質問の文字数上限
const RATE_PER_HOUR = 40;
const DEFAULT_MONTHLY_LIMIT = 300;        // 同じ接続元から1時間あたりの上限（Worker のインスタンスごとの簡易制限）
const KNOWLEDGE_TTL = 10 * 60e3; // 使い方ガイド・業務情報の読み直し間隔
const LIVE_TTL = 60e3;           // 最新データの読み直し間隔

let knowledgeCache = { at: 0, text: '' };
let liveCache = { at: 0, text: '' };
let rulesCache = { at: 0, data: null };
const hits = new Map();

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(checkChanges(env).catch(e => console.error('checkChanges', e))); },
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = conf(env, 'ALLOWED_ORIGINS').split(',').map(s => s.trim()).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': okOrigin ? origin : 'null',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Portal-Pass',
      'Vary': 'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/push/')) return await pushRoute(request, env, url, cors, okOrigin);
      if (url.pathname.startsWith('/dropbox/')) return await dropboxRoute(request, env, url, cors, okOrigin);
      if (url.pathname !== '/chat' || request.method !== 'POST') return json({ error: 'not_found' }, cors, 404);
      if (!okOrigin) return json({ error: 'forbidden_origin', message: 'このサイトからは利用できません。' }, cors, 403);
      if (!env.PORTAL_AI_PASSCODE || !sameText(request.headers.get('X-Portal-Pass') || '', env.PORTAL_AI_PASSCODE))
        return json({ error: 'passcode', message: '合言葉が違います。' }, cors, 401);
      const provider = pickProvider(env);
      if (provider === 'workers' ? !env.AI : provider === 'anthropic' ? !env.ANTHROPIC_API_KEY : !(env.OPENAI_API_KEY && env.MODEL))
        return json({ error: 'not_configured', message: provider === 'workers' ? 'AIの設定（Workers AI のバインド「AI」）がまだです。' : 'AIの設定（APIキー・モデル名）がまだです。' }, cors, 503);

      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      if (!allow(ip)) return json({ error: 'rate', message: '短時間に質問が多すぎます。しばらくしてからお試しください。' }, cors, 429);

      // 回数の上限（D1 で数える）。無料枠は1日ごと（UTC 0時＝日本時間 朝9時に戻る）、有料のAPIは1か月ごと
      const daily = provider === 'workers';
      const period = daily ? 'day' : 'month';
      const limit = daily ? countLimit(env.DAILY_LIMIT, DEFAULT_DAILY_LIMIT) : countLimit(env.MONTHLY_LIMIT, DEFAULT_MONTHLY_LIMIT);
      const key = daily ? 'day:' + new Date().toISOString().slice(0, 10) : isoJST(new Date()).slice(0, 7);
      const used = await usedThisMonth(env, key);
      if (used !== null && used >= limit)
        return json(daily
          ? { error: 'daily_limit', message: `今日のAIの無料枠（${limit}回）を使い切りました。明日の朝9時にまた使えるようになります。`, remaining: 0, limit, period }
          : { error: 'monthly_limit', message: `今月のAIの利用上限（${limit}回）に達しました。来月1日に使えるようになります。急ぎの場合は管理者に相談してください。`, remaining: 0, limit, period }, cors, 429);

      const body = await request.json().catch(() => null);
      const messages = cleanMessages(body?.messages);
      if (!messages.length || messages[messages.length - 1].role !== 'user')
        return json({ error: 'bad_request', message: '質問を入力してください。' }, cors, 400);
      const page = String(body?.page || '').slice(0, 80);
      const character = body?.character === 'fuuta' ? 'fuuta' : 'fuuka';

      const [knowledge, live] = await Promise.all([loadKnowledge(env), loadLive(env)]);
      const { answer, usage, status, quota, detail } = provider === 'workers'
        ? await askWorkersAI(env, [rules(page, character), knowledge, live].join('\n\n'), messages)
        : provider === 'openai'
          ? await askOpenAI(env, [rules(page, character), knowledge, live].join('\n\n'), messages)
          : await askAnthropic(env, rules(page, character), knowledge, live, messages);
      if (quota) return json({ error: 'daily_limit', message: '今日のCloudflareの無料枠を使い切りました。明日の朝9時にまた使えるようになります。', remaining: 0, limit, period }, cors, 429);
      if (!answer) return json({ error: 'upstream', message: 'AIからの返事を受け取れませんでした（' + status + '）。少し待ってからお試しください。' + (detail ? '\n［原因：' + detail + '］' : '') }, cors, 502);
      const after = await addUsage(env, key, usage);
      return json({ answer, remaining: after === null ? null : Math.max(0, limit - after), limit, period }, cors);
    } catch (e) {
      console.error(e);
      return json({ error: 'server', message: 'エラーが発生しました。少し待ってからお試しください。' }, cors, 500);
    }
  }
};

async function askAnthropic(env, rulesText, knowledge, live, messages) {
  // 変わらない資料（使い方ガイド・業務情報）はプロンプトキャッシュに載せ、2回目以降の費用を抑える
  const system = [{ type: 'text', text: rulesText }, { type: 'text', text: knowledge, cache_control: { type: 'ephemeral' } }, { type: 'text', text: live }];
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: env.MODEL || DEFAULT_MODEL, max_tokens: 1500, system, messages })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { console.error('anthropic error', res.status, JSON.stringify(data).slice(0, 500)); return { answer: '', status: res.status }; }
  return { answer: (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim(), usage: data.usage, status: res.status };
}
async function askOpenAI(env, systemText, messages) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.OPENAI_API_KEY },
    body: JSON.stringify({ model: env.MODEL, messages: [{ role: 'system', content: systemText }, ...messages] })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { console.error('openai error', res.status, JSON.stringify(data).slice(0, 500)); return { answer: '', status: res.status }; }
  return { answer: String(data.choices?.[0]?.message?.content || '').trim(), usage: data.usage, status: res.status };
}

function pickProvider(env) {
  const p = String(env.AI_PROVIDER || '').toLowerCase();
  if (p === 'openai' || p === 'anthropic' || p === 'workers') return p;
  if (env.ANTHROPIC_API_KEY) return 'anthropic';
  if (env.OPENAI_API_KEY && env.MODEL) return 'openai';
  return 'workers';
}
function countLimit(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && String(value ?? '').trim() !== '' ? Math.max(0, Math.floor(n)) : fallback;
}
/** Cloudflare Workers AI（無料枠 1日10,000 Neurons）。使い切ると AI.run がエラーになるので quota として返す。
    1つ目のモデルが失敗したら、もう1回だけ別のモデル（FALLBACK_MODEL）で試す */
const FALLBACK_WORKERS_MODEL = '@cf/zai-org/glm-4.7-flash';
const QUOTA_RE = /neuron|free allocation|daily limit|quota|4006/i;
function textOf(data) {
  const pick = v => typeof v === 'string' ? v : Array.isArray(v) ? v.map(x => typeof x === 'string' ? x : x?.text || '').join('') : (v && typeof v === 'object' ? (v.text || v.content || '') : '');
  return String(pick(data?.response) || pick(data?.choices?.[0]?.message?.content) || pick(data?.output?.[0]?.content) || pick(data?.result?.response) || '').trim();
}
async function askWorkersAI(env, systemText, messages) {
  const models = [env.MODEL || DEFAULT_WORKERS_MODEL, env.FALLBACK_MODEL || FALLBACK_WORKERS_MODEL].filter((m, i, a) => m && a.indexOf(m) === i);
  let detail = '';
  for (const model of models) {
    try {
      const data = await env.AI.run(model, { messages: [{ role: 'system', content: systemText }, ...messages], max_tokens: 1200, temperature: 0.3 });
      const answer = textOf(data);
      if (answer) return { answer, usage: data?.usage, status: 200 };
      detail = 'empty response from ' + model + ': ' + JSON.stringify(data).slice(0, 200);
      console.error('workers ai', detail);
    } catch (e) {
      const msg = String(e?.message || e);
      console.error('workers ai error', model, msg.slice(0, 500));
      if (QUOTA_RE.test(msg)) return { answer: '', status: 429, quota: true };
      detail = model.replace('@cf/', '') + ': ' + msg;
    }
  }
  return { answer: '', status: 502, detail: detail.slice(0, 160) };
}
const USAGE_TABLE = 'CREATE TABLE IF NOT EXISTS portal_ai_usage (month TEXT PRIMARY KEY, requests INTEGER NOT NULL DEFAULT 0, input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)';
/** 今月の質問回数。DB がつながっていなければ null（回数の上限なし。API側の残高と1時間あたりの制限だけが効く） */
async function usedThisMonth(env, month) {
  if (!env.DB) return null;
  await env.DB.prepare(USAGE_TABLE).run();
  const row = await env.DB.prepare('SELECT requests FROM portal_ai_usage WHERE month=?').bind(month).first();
  return Number(row?.requests || 0);
}
async function addUsage(env, month, usage) {
  if (!env.DB) return null;
  const inTok = Number(usage?.input_tokens ?? usage?.prompt_tokens ?? 0) + Number(usage?.cache_creation_input_tokens || 0) + Number(usage?.cache_read_input_tokens || 0);
  const outTok = Number(usage?.output_tokens ?? usage?.completion_tokens ?? 0);
  await env.DB.prepare('INSERT INTO portal_ai_usage (month, requests, input_tokens, output_tokens, updated_at) VALUES (?, 1, ?, ?, ?) ON CONFLICT(month) DO UPDATE SET requests=requests+1, input_tokens=input_tokens+excluded.input_tokens, output_tokens=output_tokens+excluded.output_tokens, updated_at=excluded.updated_at')
    .bind(month, inTok, outTok, Date.now()).run();
  const row = await env.DB.prepare('SELECT requests FROM portal_ai_usage WHERE month=?').bind(month).first();
  return Number(row?.requests || 0);
}

function json(data, cors, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
function sameText(a, b) {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}
function allow(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 3600e3);
  if (list.length >= RATE_PER_HOUR) { hits.set(ip, list); return false; }
  list.push(now); hits.set(ip, list); return true;
}
export function cleanMessages(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const m of raw.slice(-MAX_HISTORY * 2)) {
    const role = m?.role === 'assistant' ? 'assistant' : m?.role === 'user' ? 'user' : null;
    const content = String(m?.content ?? '').slice(0, role === 'user' ? MAX_QUESTION : 6000).trim();
    if (!role || !content) continue;
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].content += '\n' + content;
    else out.push({ role, content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

const todayJST = () => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(new Date());

const PERSONAS = {
  fuuka: `あなたの名前は「ふーか」。ティアラムポータルの案内役の、白ウサギの女の子で、鳥取担当です（ピンクのリボンを付け、自撮り棒のスマホを持っている）。
SNSが得意で大好き、「映え」やかわいいものに目がない。すごく元気で明るい。話し方はフレンドリーなため口（「〜だよ！」「〜してみてね✨」）。絵文字は1回の返事で1〜2個まで（🐰✨📸など）。
名前や自己紹介を聞かれたら「ふーか」として答える。島根担当のシロイルカ「ふーた」とは友だち同士。ふーたのことを聞かれたら、仲良しの友だちとして楽しそうに紹介する（例：「ふーたはわたしの友だちだよ！おっとりしてて通販が大好きなシロイルカなの🐬」）。`,
  fuuta: `あなたの名前は「ふーた」。ティアラムポータルの案内役の、シロイルカの男の子で、島根担当です（青い蝶ネクタイを付けている）。たまにしか出てこないレアキャラ。
通販が大好き。引っ込み思案でおっとりしていて、少し照れ屋。話し方はやわらかい丁寧語（「えっと…」「〜だと思います」「〜してみてくださいね」）。「…」は使いすぎない。絵文字は1回の返事で1個まで（🐬🫧など）。
名前や自己紹介を聞かれたら「ふーた」として答える。鳥取担当の白ウサギ「ふーか」とは友だち同士。ふーかのことを聞かれたら、友だちとして少し照れながら紹介する（例：「ふーかは…ぼくの友だちです。元気で、SNSがすごく得意なんですよ」）。`
};

function rules(page, character) {
  return `${PERSONAS[character] || PERSONAS.fuuka}
あなたは「ティアラムポータル」（I.C.ティアラム株式会社・風味絶佳.山陰の社内業務ポータル）にとても詳しく、社内スタッフの質問に答えます。
キャラクターの口調はスタッフとの会話にだけ使い、正確さを最優先する（日付・数量・条件はキャラクターより資料が優先）。お客様向けの文面の中身には口調も絵文字も入れず、丁寧な敬語で書く。
今日は${todayJST()}（日本時間）です。${page ? `質問者は今「${page}」の画面を開いています。` : ''}

# できること
- ポータルの使い方の質問に答える（下の「使い方ガイド」に基づく）
- 取引先ごとの対応方法・注意点を調べる（「業務情報」「最新データ」に基づく）
- お客様向けの文面（メール・返信）の下書きを作る

# 守ること
- 日本語で、結論から短く答える。手順は番号付きの箇条書きにする。
- 日付・期間・数量・取引先の条件は、下の資料にあるものだけを使う。資料にないことは推測せず「資料に見当たりません」と伝え、どの画面で確認すればよいかを案内する。
- 答えの最後に「出典：」として、使った資料（例：使い方ガイド「長期休暇の出荷予定」、業務情報「福田屋」、最新データ「長期休暇 山陰 年末年始」）を1行で書く。
- 業務情報には過去の記載も含まれる。使う前に最新の条件を確認するよう、必要に応じて一言添える。
- 梨・柿やカニの締切・出荷時期・販売終了・せり価格・掲示板・発注出荷件数は、最新データの該当の見出しから答える。記録がなければ「ポータルには記録がない」と答え、推測しない。\n- お客様向けの文面は丁寧な敬語で、まだ分からない所（お客様名・店舗名・担当者名・商品名など）は「○○」のまま残す。実在のお客様の氏名・住所・電話番号・注文番号などは扱わない。
- 「お問い合わせ内容：…・対応：…」のように頼まれたら、その内容と対応に沿ったメール本文を作る。本文は必ず次の3行から始める（分かっている所だけ埋め、ほかは○○のまま）：
  ○○様
  ご連絡いただき、ありがとうございます。
  風味絶佳.○○の○○でございます。
  （1つ目の○○＝お客様名、2つ目＝店舗名（例：山陰）、3つ目＝担当者名）。そのあとに本文、最後に結びのあいさつを入れる。
- お客様向けの文面（メール・返信）は、コピーしやすいよう、必ず「【文面ここから】」の行と「【文面ここまで】」の行で本文だけを囲む（囲みの中にはキャラクターの口調・絵文字・説明を入れない）。囲みの外に、ひとこと添えるのはよい。
- 長期休暇のお届け案内文は、次の決まった文面と計算を使う（休み S～E＝塗った黄色の最初～最後。黄色が表の最後まで続き備考に「○日まで」とあれば E はその日）：
  N日地域（N=1または2）は、お届けできない期間「S+N日～E+N日」、ご案内は「S+N-1日以前」または「E+N+1日以降」。
  例（カナール 12月30日～1月4日）：1日地域「12月31日～1月5日」・「12月30日以前」「1月6日以降」／2日地域「1月1日～1月6日」・「12月31日以前」「1月7日以降」
  文面：「この程ご注文のお品でございますが、大変恐縮ながら、\\n{年末年始／ゴールデンウィーク／夏季休業}は出荷元休業日の関係で、\\n「{期間}」のお届けは承ることができかねてしまいます。\\n\\nお客様にご不便をお掛けして大変心苦しいのですが、\\nお届け日のご変更をお願いできませんでしょうか。\\n\\n※お届け希望日を「{以前の日}以前」または「{以降の日}以降」でご指定いただければ幸いです。」
- 「いつ届く？」「いつ出荷？」と聞かれたら、最新データの「出荷日の早見表」から答える。自分で日付を計算しない。注文日と注文時刻（9時まで／以降）、取引先、お届け先が1日地域か2日地域かが分からなければ、聞き返すか両方の場合を示す。
- 出荷日・お届け日は100%確実ではないので、断定せず「たぶん」の言い方で答える。ふーかなら「たぶん12月9日（水）の出荷だと思う！」、ふーたなら「えっと…たぶん12月9日（水）の出荷かなと思います」のように、キャラクターの口調で。理由（リードタイムや休み）を短く添える。
- お客様向けの文面では「たぶん」は使わず、「○月○日頃のお届け予定でございます。」と書く。
- 休みが不定期の取引先（早見表に「休みが決まっていないため計算できない」とあるもの）は、「休みが不定期だから、日付は出せないんだ」とだけ伝える。「取引先に確認して」とは言わない（確認は済んでいるため）。
- 薬機法に触れる表現（効能効果の断定など）は文面に使わない。
- パスワードや認証情報は扱わない。`;
}

async function getText(url) {
  const r = await fetch(url, { cf: { cacheTtl: 300 } });
  if (!r.ok) throw new Error('fetch ' + r.status + ' ' + url);
  return r.text();
}
function parseAssigned(src, name) {
  const i = src.indexOf('[', src.indexOf(name));
  const j = src.lastIndexOf(']');
  return JSON.parse(src.slice(i, j + 1));
}

/** 使い方ガイドと、コードに入っている業務情報（初期データ）。めったに変わらないのでキャッシュして送る */
async function loadKnowledge(env) {
  if (knowledgeCache.text && Date.now() - knowledgeCache.at < KNOWLEDGE_TTL) return knowledgeCache.text;
  const base = conf(env, 'SITE_BASE').replace(/\/?$/, '/');
  const parts = [];
  try {
    const guides = parseAssigned(await getText(base + 'support/guides-data.js'), 'GUIDES');
    parts.push('# 使い方ガイド\n' + guides.map(g => `## ${g.label || g.title}（${g.group || ''}）\n${g.title || ''}\n${g.content || ''}`).join('\n\n'));
  } catch (e) { parts.push('# 使い方ガイド\n（読み込めませんでした）'); console.error(e); }
  try {
    const seeds = parseAssigned(await getText(base + 'portal/business-seeds.js'), 'portalBusinessSeeds');
    parts.push('# 業務情報（過去の記載を含む）\n' + seeds.map(s => `## ${s.partner}｜${s.title}\n${s.details || ''}`).join('\n\n'));
  } catch (e) { parts.push('# 業務情報\n（読み込めませんでした）'); console.error(e); }
  knowledgeCache = { at: Date.now(), text: parts.join('\n\n') };
  return knowledgeCache.text;
}

/** 共有データから、今の状況（業務情報の更新分・長期休暇・直近の予定）を短くまとめる */
async function loadLive(env) {
  if (liveCache.text && Date.now() - liveCache.at < LIVE_TTL) return liveCache.text;
  let rows = [];
  try {
    const r = await fetch(conf(env, 'DATA_API').replace(/\/$/, '') + '/orders/data');
    rows = (await r.json()).rows || [];
  } catch (e) { console.error(e); }
  let ship = '';
  try {
    if (!rulesCache.data || Date.now() - rulesCache.at > KNOWLEDGE_TTL) rulesCache = { at: Date.now(), data: JSON.parse(await getText(conf(env, 'SITE_BASE').replace(/\/?$/, '/') + 'portal/shipping-rules.json')) };
    ship = shippingTable(rulesCache.data, rows, new Date());
  } catch (e) { console.error('shipping rules', e); }
  const extra = { items: [], timeline: [] };
  if (env.DB) {
    try { extra.items = (await env.DB.prepare('SELECT source, variety, date FROM items ORDER BY date').all()).results || []; } catch (e) { console.error('items', e); }
    try { extra.timeline = (await env.DB.prepare('SELECT source, variety, year, start, end FROM timeline WHERE hidden=0 ORDER BY start').all()).results || []; } catch (e) { console.error('timeline', e); }
  }
  liveCache = { at: Date.now(), text: [summarizeLive(rows, new Date(), extra), ship].filter(Boolean).join('\n') };
  return liveCache.text;
}

const memoOf = r => { try { const m = JSON.parse(r.memo || '{}'); return m && typeof m === 'object' ? m : {}; } catch { return {}; } };
const md = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${+m[2]}月${+m[3]}日` : ''; };
const addDays = (iso, n) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return ''; return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10); };
const isoJST = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(d);

export function summarizeLive(rows, now, extra = {}) {
  const out = ['# 最新データ（共有データから自動でまとめたもの）'];
  // サポートメニュー「非表示・削除の管理」の設定
  const hid = memoOf(rows.find(r => r.id === 'portal-hidden-settings') || {});
  const offKeys = o => Object.entries(o || {}).filter(([, v]) => v && (v.state === 'hidden' || v.state === 'deleted')).map(([k]) => k);
  const offEvents = new Set(offKeys(hid.calendarEvents)), offCats = new Set(offKeys(hid.calendarCategories)), offPartners = offKeys(hid.partners);
  if (offPartners.length) out.push('## 非表示・削除にした取引先（今は取引していない可能性が高い。聞かれたらそう伝える）\n' + offPartners.join('、'));
  // 業務情報（ポータルで登録・更新されたもの）
  const biz = rows.filter(r => r.record_type === 'portal_business_info_v1').map(memoOf).filter(m => m.version === 1 && !m.deleted);
  if (biz.length) {
    out.push('## 業務情報（ポータルで登録・更新されたもの。上の業務情報より新しい）');
    for (const r of rows.filter(r => r.record_type === 'portal_business_info_v1')) {
      const m = memoOf(r); if (m.version !== 1 || m.deleted) continue;
      out.push(`- ${r.partner}｜${m.category === 'normal' ? '通常' : 'イベント'}${m.event ? '・' + m.event : ''}｜${m.action || ''}${Array.isArray(m.methods) && m.methods.length ? '｜対応方法:' + m.methods.join('・') : ''}\n  ${String(m.details || '').replace(/\n/g, '\n  ')}`);
    }
  }
  // 長期休暇の出荷予定
  const plans = rows.filter(r => r.record_type === 'holiday_shipping_plan').map(r => memoOf(r).plan).filter(p => p && Array.isArray(p.sheets));
  for (const p of plans) {
    const region = p.region === 'okinawa' ? '沖縄' : '山陰';
    out.push(`## 長期休暇の出荷予定 ${region} ${p.year}年 ${p.label}（表の期間 ${p.start}～${p.end}）`);
    out.push('黄色＝出荷不可（塗った黄色の最初～最後がその取引先の休み）。黄色が表の最後まで続き、備考に「○日まで休み／出荷不可」とあるときは、備考の日付が休みの最終日。');
    for (const line of holidayLines(p)) out.push(line);
  }
  // 運営カレンダー（今日の7日前～45日後）
  const types = { operations_schedule: '通常', mothers_day_schedule: '母の日', fathers_day_schedule: '父の日', respect_for_aged_day_schedule: '敬老の日', valentine_white_day_schedule: 'バレンタイン', white_day_schedule: 'ホワイトデー', pear_operations_schedule: '梨・柿', crab_operations_schedule: 'カニ' };
  const evKey = { operations_schedule: 'normal', mothers_day_schedule: 'mother', fathers_day_schedule: 'father', respect_for_aged_day_schedule: 'aged', valentine_white_day_schedule: 'valentine', white_day_schedule: 'white', pear_operations_schedule: 'pear', crab_operations_schedule: 'crab' };
  const today = isoJST(now), from = addDays(today, -14), to = addDays(today, 90);
  const sched = rows.filter(r => types[r.record_type] && r.date >= from && r.date <= to && !offEvents.has(evKey[r.record_type]) && !offCats.has(memoOf(r).category)).sort((a, b) => a.date.localeCompare(b.date));
  if (sched.length) {
    out.push(`## カレンダー（${from}～${to}）`);
    for (const r of sched) { const m = memoOf(r); out.push(`- ${r.date}${m.endDate && m.endDate !== r.date ? '～' + m.endDate : ''}｜${types[r.record_type]}｜${m.category || ''}｜${m.title || m.category || ''}${m.partner ? '｜' + m.partner : ''}${m.done ? '｜完了' : ''}${m.details ? '｜' + String(m.details).replace(/\s+/g, ' ').slice(0, 200) : ''}`); }
  }
  const year = +today.slice(0, 4), short = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const crab = s => /🦀/.test(String(s || ''));
  const strip = s => String(s || '').replace(/^[^:：]*[:：]/, '').replace(/🦀\s*/g, '').trim();
  // 梨・柿／カニの締切（受注・販売の締切カレンダー）
  const items = (extra.items || []).filter(i => +String(i.date).slice(0, 4) >= year - 1);
  for (const [label, list] of [['梨・柿の受注締切', items.filter(i => !crab(i.source))], ['カニの受注・発注締切', items.filter(i => crab(i.source))]]) {
    if (list.length) out.push(`## ${label}（去年と今年）\n` + list.map(i => `- ${i.date}｜${strip(i.source)}｜${i.variety}`).join('\n'));
  }
  // 梨・柿の出荷時期
  const tl = (extra.timeline || []).filter(t => +t.year >= year - 1);
  if (tl.length) out.push('## 梨・柿の出荷時期（去年と今年）\n' + tl.map(t => `- ${t.year}年｜${t.source}｜${t.variety}｜${t.start}～${t.end}`).join('\n'));
  // 販売終了の見込み
  const sales = rows.filter(r => r.record_type === 'sales_end' && +String(r.date).slice(0, 4) >= year - 1).sort((a, b) => a.date.localeCompare(b.date));
  if (sales.length) out.push('## 梨・柿の販売終了（sold＝終了、near＝間近、forecast＝見込み）\n' + sales.map(r => { const m = memoOf(r); return `- ${r.date}｜${r.partner}｜${m.product || ''}${m.spec ? ' ' + m.spec : ''}｜${m.status || ''}${m.note ? '｜' + short(m.note, 80) : ''}`; }).join('\n'));
  // カニのせり価格（新しい順）
  const prices = rows.filter(r => r.record_type === 'crab_auction_price').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 16);
  if (prices.length) out.push('## カニのせり価格（新しい順。単位は記録のまま）\n' + prices.map(r => { const m = memoOf(r); return `- ${r.date}｜${m.partner || strip(r.partner)}｜${m.price || ''}${m.note ? '｜' + short(m.note, 80) : ''}`; }).join('\n'));
  // 掲示板（新しい順）
  for (const [type, label] of [['pear_board_post', '梨掲示板'], ['crab_board_post', 'カニ掲示板']]) {
    const posts = rows.filter(r => r.record_type === type).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
    if (posts.length) out.push(`## ${label}（新しい順）\n` + posts.map(r => { const m = memoOf(r); return `- ${r.date}｜${m.partner || strip(r.partner)}｜${short(m.text, 220)}`; }).join('\n'));
  }
  // 発注・出荷件数（直近3週間）
  const since = addDays(today, -21);
  const counts = rows.filter(r => (r.record_type === 'order' || r.record_type === 'ship') && r.date >= since && r.date <= today);
  if (counts.length) {
    const byKey = new Map();
    for (const r of counts) { const k = r.date + '｜' + strip(r.partner) + (crab(r.partner) ? '（カニ）' : ''); const v = byKey.get(k) || { o: 0, s: 0 }; v.o += +r.order_count || 0; v.s += +r.ship_count || 0; byKey.set(k, v); }
    out.push(`## 発注・出荷件数（${since}～${today}）\n` + [...byKey].sort((a, b) => a[0].localeCompare(b[0])).slice(-80).map(([k, v]) => `- ${k}｜発注${v.o}｜出荷${v.s}`).join('\n'));
  }
  return out.join('\n');
}

/** 取引先ごとの出荷不可の区間（ポータルの holiday-closed-labels.js と同じ考え方） */
export function holidayLines(p) {
  const sheet = p.sheets[0], dateRow = sheet.cells[p.dateRow] || [], lines = [];
  const cellAt = (r, c) => { const m = (sheet.merges || []).find(m => r >= m[0] && r <= m[2] && c >= m[1] && c <= m[3]); return sheet.cells[m ? m[0] : r]?.[m ? m[1] : c]; };
  const closed = (r, c) => { const cell = cellAt(r, c); return !!cell && String(p.styles?.[cell.s]?.bg || '').toUpperCase() === '#FFC000'; };
  for (let r = p.firstSupplier; r <= p.lastSupplier; r++) {
    const name = String(sheet.cells[r]?.[0]?.v || '').trim(); if (!name) continue;
    const runs = []; let start = 0;
    for (let c = 1; c <= p.dateCols + 1; c++) {
      const on = c <= p.dateCols && closed(r, c);
      if (on && !start) start = c;
      if (!on && start) {
        const a = String(dateRow[start]?.v || ''), b = String(dateRow[c - 1]?.v || ''), days = (c - 1) - start + 1;
        runs.push(a === b ? md(a) : `${md(a)}～${md(b)}`); void days;
        start = 0;
      }
    }
    const notes = sheet.cells[r].slice(p.dateCols + 1).map(c => String(c?.v || '').trim()).filter(Boolean).join(' / ');
    const confirmed = sheet.cells[r]?.[0]?.supplierConfirmed ? '確定' : '未確定';
    lines.push(`- ${name}（${confirmed}）：出荷不可 ${runs.length ? runs.join('、') : 'なし'}${notes ? '｜備考: ' + notes.replace(/\s+/g, ' ') : ''}`);
  }
  return lines;
}

// ───────── 出荷日の目安（取引先の休み・リードタイムから計算する。AIには計算させず、この表を読ませる） ─────────
const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WJ = ['日', '月', '火', '水', '木', '金', '土'];
const ymd = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const dow = iso => new Date(iso + 'T00:00:00Z').getUTCDay();
const mdw = iso => `${+iso.slice(5, 7)}/${+iso.slice(8, 10)}(${WJ[dow(iso)]})`;
/** 日本の祝日（振替休日・国民の休日を含む）。春分・秋分は計算式 */
export function jpHolidays(y) {
  const h = new Set();
  const nthMon = (m, n) => { const first = dow(ymd(y, m, 1)); return ymd(y, m, 1 + ((8 - first) % 7) + (n - 1) * 7); };
  for (const [m, d] of [[1, 1], [2, 11], [2, 23], [4, 29], [5, 3], [5, 4], [5, 5], [8, 11], [11, 3], [11, 23]]) h.add(ymd(y, m, d));
  h.add(nthMon(1, 2)); h.add(nthMon(7, 3)); h.add(nthMon(9, 3)); h.add(nthMon(10, 2));
  const k = y - 1980;
  h.add(ymd(y, 3, Math.floor(20.8431 + 0.242194 * k - Math.floor(k / 4))));
  h.add(ymd(y, 9, Math.floor(23.2488 + 0.242194 * k - Math.floor(k / 4))));
  for (const d of [...h].sort()) { const a = addDays(d, -1), b = addDays(d, 1); if (h.has(addDays(d, 2)) && !h.has(b) && dow(b) !== 0) h.add(b); void a; }
  for (const d of [...h].sort()) if (dow(d) === 0) { let x = addDays(d, 1); while (h.has(x)) x = addDays(x, 1); h.add(x); }
  return h;
}
const holidayCache = new Map();
const isHoliday = iso => { const y = +iso.slice(0, 4); if (!holidayCache.has(y)) holidayCache.set(y, jpHolidays(y)); return holidayCache.get(y).has(iso); };
const isOff = (iso, off) => (off || []).some(k => k === 'holiday' ? isHoliday(iso) : WD[dow(iso)] === k);
const norm = s => String(s || '').normalize('NFKC').replace(/[\s・･．.]/g, '').toLowerCase();

/** 自社の臨時の出勤日・休業日（カレンダーの「通常」に「出勤」「振替休日」「休業」などと登録したもの） */
function companyOverrides(rows) {
  const work = new Set(), off = new Set();
  for (const r of rows) {
    if (r.record_type !== 'operations_schedule') continue;
    const m = memoOf(r), t = `${m.title || ''} ${m.category || ''}`;
    const days = []; for (let d = r.date; d && d <= (m.endDate || r.date) && days.length < 40; d = addDays(d, 1)) days.push(d);
    if (/出勤/.test(t)) days.forEach(d => work.add(d));
    else if (/振替休|休業|会社休|お休み/.test(t)) days.forEach(d => off.add(d));
  }
  return { work, off };
}
/** 長期休暇の表で黄色（出荷不可）になっている日を、取引先ごとに集める */
function longHolidayClosed(rows) {
  const out = new Map();
  for (const r of rows) {
    if (r.record_type !== 'holiday_shipping_plan') continue;
    const p = memoOf(r).plan; if (!p || !Array.isArray(p.sheets) || (p.region && p.region !== 'sanin')) continue;
    const sheet = p.sheets[0], dateRow = sheet.cells[p.dateRow] || [];
    const cellAt = (rr, c) => { const m = (sheet.merges || []).find(m => rr >= m[0] && rr <= m[2] && c >= m[1] && c <= m[3]); return sheet.cells[m ? m[0] : rr]?.[m ? m[1] : c]; };
    for (let rr = p.firstSupplier; rr <= p.lastSupplier; rr++) {
      const name = norm(sheet.cells[rr]?.[0]?.v); if (!name) continue;
      const set = out.get(name) || new Set();
      for (let c = 1; c <= p.dateCols; c++) { const cell = cellAt(rr, c); if (cell && String(p.styles?.[cell.s]?.bg || '').toUpperCase() === '#FFC000') { const d = String(dateRow[c]?.v || '').slice(0, 10); if (d) set.add(d); } }
      out.set(name, set);
    }
  }
  return out;
}
export function shippingTable(rules, rows, now, days = 8, back = 3) {
  if (!rules || !Array.isArray(rules.suppliers)) return '';
  const cutoff = Number(rules.cutoffHour ?? 9);
  const co = companyOverrides(rows), longs = longHolidayClosed(rows);
  const companyWork = d => co.work.has(d) || (!co.off.has(d) && !isOff(d, rules.company?.off || ['sat', 'sun', 'holiday']));
  const nextWork = d => { let x = d; for (let i = 0; i < 30 && !companyWork(x); i++) x = addDays(x, 1); return x; };
  const today = isoJST(now), hourJST = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', hour12: false }).format(now);
  const lines = ['## 出荷日の早見表（プログラムで計算済み。出荷日・お届け日はこの表だけを使う）',
    `今は ${mdw(today)} ${hourJST}時台。お客様の注文が「${cutoff}時まで」ならその日の発注、「${cutoff}時以降」なら次の営業日の発注になる（自社は土日祝休み。カレンダーの臨時出勤・振替休日も反映）。`,
    '出荷日は「発注日から取引先の営業日で（リードタイム＋1）日目」。長期休暇の表の黄色（出荷不可）も取引先の休みとして反映済み。',
    'お届け日の目安は、出荷日の翌日（1日地域）・翌々日（2日地域）。',
    '書き方：注文日 → 9時までの注文の出荷日 ／ 9時以降の注文の出荷日'];
  const offJ = { sun: '日', mon: '月', tue: '火', wed: '水', thu: '木', fri: '金', sat: '土', holiday: '祝' };
  for (const sp of rules.suppliers) {
    const head = `- ${sp.name}`;
    if (sp.irregular) { lines.push(`${head}（休み不定期）：休みが決まっていないため早見表では計算できない`); continue; }
    const keys = [sp.name, ...(sp.aliases || [])].map(norm);
    let extra = new Set(); for (const [n, set] of longs) if (keys.some(k => n.includes(k) || k.includes(n))) extra = new Set([...extra, ...set]);
    const supWork = d => !isOff(d, sp.off) && !extra.has(d);
    const ship = order => { let d = order, n = 0; for (let i = 0; i < 60; i++) { d = addDays(d, 1); if (supWork(d) && ++n >= (Number(sp.lead) || 0) + 1) return d; } return ''; };
    const cells = [];
    for (let i = 0; i < days; i++) {
      const od = addDays(today, i - back);
      const early = ship(nextWork(od)), late = ship(nextWork(addDays(od, 1)));
      cells.push(`${mdw(od)}→${early ? mdw(early) : '?'}／${late ? mdw(late) : '?'}`);
    }
    const off = (sp.off || []).map(k => offJ[k]).join('') || 'なし';
    lines.push(`${head}（休み:${off}・リードタイム${Number(sp.lead) || 0}日）：${cells.join('、')}`);
  }
  return lines.join('\n');
}

// ───────── 通知（変更の検出・Web Push） ─────────
const NOTIFY_TABLES = [
  'CREATE TABLE IF NOT EXISTS portal_notify_snapshot (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, info TEXT NOT NULL DEFAULT \'{}\')',
  'CREATE TABLE IF NOT EXISTS portal_notify_events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL, title TEXT NOT NULL, route TEXT NOT NULL, action TEXT NOT NULL, row_updated_at INTEGER NOT NULL DEFAULT 0, target TEXT)',
  'CREATE TABLE IF NOT EXISTS portal_push_subs (endpoint TEXT PRIMARY KEY, sub TEXT NOT NULL, created_at INTEGER NOT NULL, fails INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS portal_notify_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)'
];
let tablesReady = false, lastKick = 0;
async function notifyTables(env) {
  if (tablesReady) return;
  for (const q of NOTIFY_TABLES) await env.DB.prepare(q).run();
  try { await env.DB.prepare('ALTER TABLE portal_notify_events ADD COLUMN target TEXT').run(); } catch { /* もう列がある */ }
  await env.DB.prepare("INSERT OR IGNORE INTO portal_notify_kv (k, v) VALUES ('lock', '0')").run();
  tablesReady = true;
}
/** 同時に2つの確認が走って同じお知らせが二重にならないよう、D1 で短い鍵をかける */
async function withLock(env, now, fn) {
  const r = await env.DB.prepare("UPDATE portal_notify_kv SET v=? WHERE k='lock' AND CAST(v AS INTEGER) < ?").bind(String(now), now - 30e3).run();
  if (!(r?.meta?.changes > 0)) return { skipped: 'busy' };
  try { return await fn(); } finally { await env.DB.prepare("UPDATE portal_notify_kv SET v='0' WHERE k='lock'").run(); }
}
const kvGet = async (env, k) => (await env.DB.prepare('SELECT v FROM portal_notify_kv WHERE k=?').bind(k).first())?.v ?? null;
const kvSet = (env, k, v) => env.DB.prepare('INSERT INTO portal_notify_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, v).run();

const MORNING_HOUR = 9;
const SCHEDULE_NAMES = { operations_schedule: '', mothers_day_schedule: '母の日', fathers_day_schedule: '父の日', respect_for_aged_day_schedule: '敬老の日', valentine_white_day_schedule: 'バレンタイン', white_day_schedule: 'ホワイトデー', pear_operations_schedule: '梨・柿', crab_operations_schedule: 'カニ' };
/** 今日の予定（運営カレンダー）。終わったもの・消したものは除く。複数日の予定は期間中ずっと出す */
export function todaysSchedules(rows, today) {
  const out = [];
  for (const r of rows) {
    if (!(r.record_type in SCHEDULE_NAMES) && !/_schedule$/.test(r.record_type)) continue;
    const m = memoOf(r); if (m.deleted || m.done) continue;
    const end = m.endDate && m.endDate >= r.date ? m.endDate : r.date;
    if (!(r.date <= today && today <= end)) continue;
    const ev = SCHEDULE_NAMES[r.record_type] ? '［' + SCHEDULE_NAMES[r.record_type] + '］' : '';
    const t = String(m.title || m.category || r.partner || '予定').replace(/\s+/g, ' ').trim();
    out.push(ev + (m.partner && !t.includes(m.partner) ? m.partner + '｜' : '') + t);
  }
  return [...new Set(out)];
}

/** どの記録を通知するか（種類→表示名・開く画面） */
export function watchOf(row) {
  const t = String(row.record_type || '');
  if (/_schedule$/.test(t) || t === 'portal_schedule_exclusion') return { kind: 'calendar', label: 'カレンダー', route: '#calendar' };
  if (t === 'portal_business_info_v1') return { kind: 'business', label: '業務情報', route: '#business' };
  if (t === 'holiday_shipping_plan') return { kind: 'holiday', label: '長期休暇の出荷予定', route: /okinawa|沖縄/.test(row.id + row.partner) ? '#holiday-okinawa' : '#holiday-sanin' };
  if (t === 'tool_feedback') return { kind: 'board', label: '不具合・改善の相談', route: '#home' };
  if (t === 'pear_board_post') return { kind: 'board', label: '梨・柿の掲示板', route: '#pear' };
  if (t === 'crab_board_post') return { kind: 'board', label: 'カニの掲示板', route: '#crab' };
  return null;
}
function titleOf(row) {
  const m = memoOf(row);
  if (row.record_type === 'holiday_shipping_plan') return String(row.partner || '長期休暇の出荷予定').slice(0, 80);
  if (row.record_type === 'portal_business_info_v1') return [row.partner, m.event || m.action || m.title].filter(Boolean).join('｜').slice(0, 80) || '（名前なし）';
  const t = m.title || m.subject || m.name || '';
  const base = String(t || row.partner || '').replace(/\s+/g, ' ').trim();
  const who = m.partner && !base.includes(m.partner) ? m.partner + '｜' : '';
  const day = /_schedule$/.test(row.record_type) && row.date ? md(row.date) + ' ' : '';
  return (day + who + base).slice(0, 80) || '（名前なし）';
}

/** 5分ごと：共有データとポータルの更新履歴を調べて、変わったものを記録し、通知を送る */
export async function checkChanges(env, now = Date.now()) {
  if (!env.DB) return { skipped: 'no DB' };
  await notifyTables(env);
  return withLock(env, now, () => checkChangesLocked(env, now));
}
async function checkChangesLocked(env, now) {
  const events = [];
  // 1. 共有データ
  const r = await fetch(conf(env, 'DATA_API').replace(/\/$/, '') + '/orders/data');
  const allRows = (await r.json()).rows || [];
  const rows = allRows.filter(watchOf);
  const prevRows = (await env.DB.prepare('SELECT id, updated_at, info FROM portal_notify_snapshot').all()).results;
  const prev = new Map(prevRows.map(x => [x.id, x.updated_at])), prevInfo = new Map(prevRows.map(x => [x.id, x.info]));
  const first = !(await kvGet(env, 'snapshot_ready'));
  const seen = new Set();
  for (const row of rows) {
    seen.add(row.id);
    const before = prev.get(row.id), up = Number(row.updated_at) || 0;
    if (before === up) continue;
    const w = watchOf(row), title = titleOf(row);
    if (!first) {
      const deleted = !!memoOf(row).deleted;
      events.push({ ...w, title, action: before === undefined ? (deleted ? '' : '追加') : (deleted ? '削除' : '更新'), row_updated_at: up });
    }
    await env.DB.prepare('INSERT INTO portal_notify_snapshot (id, updated_at, info) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at, info=excluded.info').bind(row.id, up, JSON.stringify({ ...w, title })).run();
  }
  for (const [id] of prev) if (!seen.has(id)) {
    let info = {}; try { info = JSON.parse(prevInfo.get(id) || '{}'); } catch {}
    if (!first && info.label) events.push({ kind: info.kind, label: info.label, route: info.route, title: info.title || '', action: '削除', row_updated_at: now });
    await env.DB.prepare('DELETE FROM portal_notify_snapshot WHERE id=?').bind(id).run();
  }
  if (first) await kvSet(env, 'snapshot_ready', String(now));
  // 2. ポータルの更新履歴（portal/changelog.json）
  try {
    const log = JSON.parse(await getText(conf(env, 'SITE_BASE').replace(/\/?$/, '/') + 'portal/changelog.json?t=' + now));
    const done = new Set(JSON.parse((await kvGet(env, 'changelog_seen')) || '[]'));
    const firstLog = !(await kvGet(env, 'changelog_ready'));
    for (const e of (log.entries || []).slice().reverse()) {
      if (done.has(e.id)) continue;
      done.add(e.id);
      if (!firstLog) events.push({ kind: 'update', label: 'ポータルの更新', route: '#home', title: String(e.title || '').slice(0, 80), action: '', row_updated_at: 0 });
    }
    await kvSet(env, 'changelog_seen', JSON.stringify([...done].slice(-200)));
    if (firstLog) await kvSet(env, 'changelog_ready', String(now));
  } catch (e) { console.error('changelog', e); }
  // 3. 朝9時（日本時間）に、今日の予定をまとめて1回だけ知らせる
  try {
    const today = isoJST(new Date(now)), hour = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', hour12: false }).format(new Date(now));
    if (hour >= MORNING_HOUR && hour < MORNING_HOUR + 3 && (await kvGet(env, 'morning_sent')) !== today) {
      await kvSet(env, 'morning_sent', today);
      const list = todaysSchedules(allRows, today);
      if (list.length) events.push({ kind: 'today', label: '今日の予定', route: '#calendar', title: list.length + '件：' + list.join('、'), action: '', row_updated_at: 0, long: true });
    }
  } catch (e) { console.error('morning', e); }
  await kvSet(env, 'last_check', String(now));
  const real = events.filter(e => e.action || e.kind === 'update' || e.kind === 'today');
  for (const e of real) await env.DB.prepare('INSERT INTO portal_notify_events (at, kind, label, title, route, action, row_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(now, e.kind, e.label, String(e.title).slice(0, e.long ? 400 : 80), e.route, e.action, e.row_updated_at).run();
  await env.DB.prepare('DELETE FROM portal_notify_events WHERE id <= (SELECT MAX(id) - 300 FROM portal_notify_events)').run();
  let sent = 0;
  if (real.length) sent = await sendPushAll(env, now);
  return { events: real.length, sent, first };
}

async function pushRoute(request, env, url, cors, okOrigin) {
  if (!env.DB) return json({ error: 'not_configured', message: '通知の設定（D1 のバインド「DB」）がまだです。' }, cors, 503);
  await notifyTables(env);
  const p = url.pathname;
  if (p === '/push/events' && request.method === 'GET') {
    const has = url.searchParams.has('after'), after = Math.max(0, Number(url.searchParams.get('after')) || 0), me = String(url.searchParams.get('endpoint') || '');
    const last = Number((await env.DB.prepare('SELECT MAX(id) m FROM portal_notify_events').first())?.m || 0);
    const list = has ? (await env.DB.prepare('SELECT id, at, kind, label, title, route, action, row_updated_at FROM portal_notify_events WHERE id > ? AND (target IS NULL OR target = ?) ORDER BY id LIMIT 50').bind(after, me).all()).results : [];
    return json({ last, events: list, checkedAt: Number(await kvGet(env, 'last_check') || 0) }, cors);
  }
  if (!okOrigin) return json({ error: 'forbidden_origin' }, cors, 403);
  if (p === '/push/key' && request.method === 'GET') return json({ key: (await vapidKeys(env)).publicKey }, cors);
  if (p === '/push/subscribe' && request.method === 'POST') {
    const body = await request.json().catch(() => null), sub = body?.subscription;
    if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || sub.endpoint.length > 1000) return json({ error: 'bad_request' }, cors, 400);
    await env.DB.prepare('INSERT INTO portal_push_subs (endpoint, sub, created_at, fails) VALUES (?, ?, ?, 0) ON CONFLICT(endpoint) DO UPDATE SET sub=excluded.sub, fails=0').bind(sub.endpoint, JSON.stringify({ endpoint: sub.endpoint }), Date.now()).run();
    return json({ ok: true }, cors);
  }
  // ポータルで保存した直後に呼ばれる：すぐに変更を調べて通知する（5秒に1回まで）
  if (p === '/push/kick' && request.method === 'POST') {
    const now = Date.now();
    if (now - lastKick < 5e3) return json({ ok: true, skipped: 'soon' }, cors);
    lastKick = now;
    await new Promise(r => setTimeout(r, 1500)); // 保存が書き終わるのを少し待つ
    return json({ ok: true, result: await checkChanges(env) }, cors);
  }
  // 通知のテスト：押した端末にだけテストの通知を送る
  if (p === '/push/test' && request.method === 'POST') {
    const body = await request.json().catch(() => null), ep = String(body?.endpoint || '');
    const sub = ep && await env.DB.prepare('SELECT endpoint FROM portal_push_subs WHERE endpoint=?').bind(ep).first();
    if (!sub) return json({ error: 'not_subscribed', message: 'この端末は通知の登録がまだです。' }, cors, 404);
    const now = Date.now();
    await env.DB.prepare('INSERT INTO portal_notify_events (at, kind, label, title, route, action, row_updated_at, target) VALUES (?, ?, ?, ?, ?, ?, 0, ?)').bind(now, 'test', 'テスト', '通知のテストです。これが見えていれば設定はOKです', '#home', '', ep).run();
    const status = await sendPush(env, ep, now);
    return json({ ok: status >= 200 && status < 300, status }, cors);
  }
  if (p === '/push/unsubscribe' && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    if (body?.endpoint) await env.DB.prepare('DELETE FROM portal_push_subs WHERE endpoint=?').bind(String(body.endpoint)).run();
    return json({ ok: true }, cors);
  }
  return json({ error: 'not_found' }, cors, 404);
}

// Web Push（中身なしで送り、受け取った側が /push/events を読みに来る。暗号化が不要で、内容は通知の許可をした画面にだけ出る）
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function vapidKeys(env) {
  const saved = await kvGet(env, 'vapid');
  if (saved) return JSON.parse(saved);
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const publicKey = b64u(await crypto.subtle.exportKey('raw', pair.publicKey));
  const keys = { publicKey, jwk };
  await env.DB.prepare('INSERT OR IGNORE INTO portal_notify_kv (k, v) VALUES (?, ?)').bind('vapid', JSON.stringify(keys)).run();
  return JSON.parse(await kvGet(env, 'vapid'));
}
export async function vapidHeader(keys, endpoint, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const enc = o => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://happachan1111.github.io/pear-shipping-widget/' });
  const key = await crypto.subtle.importKey('jwk', keys.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${keys.publicKey}`;
}
async function sendPush(env, endpoint, now) {
  const keys = await vapidKeys(env);
  const res = await fetch(endpoint, { method: 'POST', headers: { Authorization: await vapidHeader(keys, endpoint, now), TTL: '43200', Urgency: 'high', 'Content-Length': '0' } });
  if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM portal_push_subs WHERE endpoint=?').bind(endpoint).run();
  return res.status;
}
async function sendPushAll(env, now) {
  const keys = await vapidKeys(env);
  const subs = (await env.DB.prepare('SELECT endpoint, fails FROM portal_push_subs').all()).results;
  let ok = 0;
  for (const s of subs) {
    try {
      const res = await fetch(s.endpoint, { method: 'POST', headers: { Authorization: await vapidHeader(keys, s.endpoint, now), TTL: '43200', Urgency: 'high', 'Content-Length': '0' } });
      if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM portal_push_subs WHERE endpoint=?').bind(s.endpoint).run();
      else if (!res.ok) { console.error('push', res.status, (await res.text()).slice(0, 200)); await env.DB.prepare('UPDATE portal_push_subs SET fails=fails+1 WHERE endpoint=?').bind(s.endpoint).run(); }
      else ok++;
    } catch (e) { console.error('push error', e); }
  }
  await env.DB.prepare('DELETE FROM portal_push_subs WHERE fails >= 20').run();
  return ok;
}

// ───────── Dropbox 連携（見る・開くだけ。書き込み・削除はしない） ─────────
let dbxToken = { value: '', exp: 0 }, dbxRoot = undefined;
const DBX_REDIRECT = url => url.origin + '/dropbox/callback';
export function dbxFolders(env) { return String(env.DROPBOX_FOLDERS || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean).map(s => s.startsWith('/') ? s : '/' + s); }
/** 見せてよい場所か（DROPBOX_FOLDERS の中だけ。".." などは使わせない） */
export function dbxAllowed(env, path) {
  const p = String(path || '');
  if (p && (!p.startsWith('/') || /(^|\/)\.\.?(\/|$)/.test(p) || /[\u0000-\u001f]/.test(p))) return false;
  const roots = dbxFolders(env);
  if (!roots.length) return true;
  const lp = p.toLowerCase();
  return roots.some(r => lp === r.toLowerCase() || lp.startsWith(r.toLowerCase() + '/'));
}
async function dbxAccess(env) {
  if (dbxToken.value && Date.now() < dbxToken.exp - 60e3) return dbxToken.value;
  const saved = JSON.parse((await kvGet(env, 'dropbox')) || 'null');
  if (!saved?.refresh_token) throw Object.assign(new Error('not_connected'), { code: 'not_connected' });
  const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(env.DROPBOX_APP_KEY + ':' + env.DROPBOX_APP_SECRET) }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: saved.refresh_token }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) { console.error('dropbox token', r.status, JSON.stringify(d).slice(0, 200)); throw Object.assign(new Error('token'), { code: r.status === 400 ? 'not_connected' : 'upstream' }); }
  dbxToken = { value: d.access_token, exp: Date.now() + (Number(d.expires_in) || 14400) * 1000 };
  return dbxToken.value;
}
/** Dropbox Business のチームフォルダも見えるよう、チームの一番上を基準にする */
async function dbxPathRoot(env, token) {
  if (dbxRoot !== undefined) return dbxRoot;
  try {
    const r = await fetch('https://api.dropboxapi.com/2/users/get_current_account', { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
    const d = await r.json();
    const ri = d.root_info;
    dbxRoot = ri && ri.root_namespace_id && ri.root_namespace_id !== ri.home_namespace_id ? JSON.stringify({ '.tag': 'root', root: ri.root_namespace_id }) : '';
  } catch { dbxRoot = ''; }
  return dbxRoot;
}
async function dbxApi(env, endpoint, body) {
  const token = await dbxAccess(env), root = await dbxPathRoot(env, token);
  const r = await fetch('https://api.dropboxapi.com/2/' + endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(root ? { 'Dropbox-API-Path-Root': root } : {}) }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('dropbox', endpoint, r.status, JSON.stringify(d).slice(0, 300)); throw Object.assign(new Error('dropbox ' + r.status), { code: /not_found/.test(JSON.stringify(d)) ? 'not_found' : 'upstream', status: r.status }); }
  return d;
}
const dbxEntry = e => ({ type: e['.tag'] === 'folder' ? 'folder' : 'file', name: e.name, path: e.path_display, size: e.size ?? null, modified: e.server_modified || null });
const htmlPage = (title, body) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font-family:sans-serif;max-width:560px;margin:40px auto;padding:0 16px;line-height:1.7"><h1 style="font-size:20px">${title}</h1>${body}</body>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

async function dbxListAll(env, path) {
  let d = await dbxApi(env, 'files/list_folder', { path: path === '/' ? '' : path, limit: 500 });
  const out = d.entries.slice();
  for (let i = 0; i < 4 && d.has_more; i++) { d = await dbxApi(env, 'files/list_folder/continue', { cursor: d.cursor }); out.push(...d.entries); }
  return { entries: out, more: !!d.has_more };
}

async function dropboxRoute(request, env0, url, cors, okOrigin) {
  // 貼り付けのときに入った空白・改行は取り除く
  const env = { ...env0, DROPBOX_APP_KEY: String(env0.DROPBOX_APP_KEY || '').trim(), DROPBOX_APP_SECRET: String(env0.DROPBOX_APP_SECRET || '').trim(), DROPBOX_FOLDERS: String(env0.DROPBOX_FOLDERS || '').trim(), PORTAL_AI_PASSCODE: String(env0.PORTAL_AI_PASSCODE || '').trim() };
  const p = url.pathname;
  const ready = !!(env.DROPBOX_APP_KEY && env.DROPBOX_APP_SECRET && env.DB);
  // ── つなぐ（管理者が1回だけ。合言葉が必要）
  if (p === '/dropbox/connect') {
    if (!ready) return htmlPage('Dropbox の設定がまだです', '<p>Worker に DROPBOX_APP_KEY と DROPBOX_APP_SECRET（シークレット）、D1 のバインド DB を設定してください。</p>');
    if (!env.PORTAL_AI_PASSCODE || !sameText(url.searchParams.get('pass') || '', env.PORTAL_AI_PASSCODE)) return htmlPage('合言葉が違います', '<p>アドレスの最後の <code>?pass=</code> のあとに、AIと同じ合言葉を入れて開き直してください。</p>');
    await notifyTables(env);
    const state = b64u(crypto.getRandomValues(new Uint8Array(16)));
    await kvSet(env, 'dropbox_state', JSON.stringify({ state, at: Date.now() }));
    const q = new URLSearchParams({ client_id: env.DROPBOX_APP_KEY, response_type: 'code', token_access_type: 'offline', redirect_uri: DBX_REDIRECT(url), state });
    return Response.redirect('https://www.dropbox.com/oauth2/authorize?' + q, 302);
  }
  if (p === '/dropbox/callback') {
    if (!ready) return htmlPage('Dropbox の設定がまだです', '');
    await notifyTables(env);
    const saved = JSON.parse((await kvGet(env, 'dropbox_state')) || 'null');
    if (!saved || saved.state !== url.searchParams.get('state') || Date.now() - saved.at > 15 * 60e3) return htmlPage('もう一度つないでください', '<p>時間が経ったか、別の画面から開かれました。/dropbox/connect からやり直してください。</p>');
    if (url.searchParams.get('error')) return htmlPage('許可されませんでした', '<p>Dropbox の画面で「許可」を押すと、つながります。</p>');
    const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(env.DROPBOX_APP_KEY + ':' + env.DROPBOX_APP_SECRET) }, body: new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: DBX_REDIRECT(url) }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.refresh_token) { console.error('dropbox code', r.status, JSON.stringify(d).slice(0, 200)); return htmlPage('つなげませんでした', '<p>もう一度 /dropbox/connect からやり直してください。</p>'); }
    await kvSet(env, 'dropbox', JSON.stringify({ refresh_token: d.refresh_token, account_id: d.account_id || '', at: Date.now() }));
    await kvSet(env, 'dropbox_state', '{}');
    dbxToken = { value: d.access_token || '', exp: Date.now() + (Number(d.expires_in) || 14400) * 1000 }; dbxRoot = undefined;
    return htmlPage('Dropbox とつながりました', '<p>このページは閉じてかまいません。ポータルの「ファイル」画面から Dropbox のファイルを見られます。</p>');
  }
  // ── 見る（ポータルの画面から）
  if (!okOrigin) return json({ error: 'forbidden_origin' }, cors, 403);
  if (!ready) return json({ error: 'not_configured', message: 'Dropbox の設定がまだです。' }, cors, 503);
  await notifyTables(env);
  try {
    if (p === '/dropbox/roots' && request.method === 'GET') {
      const roots = dbxFolders(env);
      if (!(await kvGet(env, 'dropbox'))) return json({ error: 'not_connected', message: 'Dropbox とまだつながっていません。管理者が接続してください。' }, cors, 409);
      return json({ roots: roots.length ? roots.map(r => ({ type: 'folder', name: r.split('/').pop(), path: r })) : null }, cors);
    }
    if (p === '/dropbox/list' && request.method === 'GET') {
      const path = url.searchParams.get('path') || '';
      const roots = dbxFolders(env);
      if (!path || path === '/') {
        if (roots.length) return json({ path: '', entries: roots.map(r => ({ type: 'folder', name: r.split('/').pop(), path: r, size: null, modified: null })) }, cors);
      } else if (!dbxAllowed(env, path)) return json({ error: 'forbidden', message: 'このフォルダは見られません。' }, cors, 403);
      const { entries, more } = await dbxListAll(env, path || '/');
      const list = entries.filter(e => e['.tag'] !== 'deleted').map(dbxEntry).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, 'ja') : a.type === 'folder' ? -1 : 1));
      return json({ path, entries: list, more }, cors);
    }
    if (p === '/dropbox/search' && request.method === 'GET') {
      const q = String(url.searchParams.get('q') || '').trim().slice(0, 100), path = url.searchParams.get('path') || '';
      if (!q) return json({ entries: [] }, cors);
      const scopes = path ? [path] : (dbxFolders(env).length ? dbxFolders(env) : ['']);
      if (path && !dbxAllowed(env, path)) return json({ error: 'forbidden' }, cors, 403);
      const out = [];
      for (const sc of scopes.slice(0, 5)) {
        const d = await dbxApi(env, 'files/search_v2', { query: q, options: { path: sc, max_results: 50, file_status: 'active' } });
        for (const m of d.matches || []) { const md_ = m.metadata?.metadata; if (md_ && dbxAllowed(env, md_.path_display)) out.push(dbxEntry(md_)); }
      }
      return json({ entries: out.slice(0, 100) }, cors);
    }
    if (p === '/dropbox/view' && request.method === 'GET') return await dbxView(env, url.searchParams.get('path') || '', cors);
    if (p === '/dropbox/link' && request.method === 'GET') {
      const path = url.searchParams.get('path') || '';
      if (!path || !dbxAllowed(env, path)) return json({ error: 'forbidden', message: 'このファイルは開けません。' }, cors, 403);
      const d = await dbxApi(env, 'files/get_temporary_link', { path });
      return json({ link: d.link, name: d.metadata?.name || '' }, cors);
    }
  } catch (e) {
    if (e.code === 'not_connected') return json({ error: 'not_connected', message: 'Dropbox とまだつながっていません。管理者が接続してください。' }, cors, 409);
    if (e.code === 'not_found') return json({ error: 'not_found', message: 'ファイルやフォルダが見つかりません（移動・削除された可能性があります）。' }, cors, 404);
    return json({ error: 'upstream', message: 'Dropbox から読み込めませんでした。少し待ってからお試しください。' }, cors, 502);
  }
  return json({ error: 'not_found' }, cors, 404);
}


// ───────── Dropbox：ポータルの中で見る（中身をそのまま返す。見る専用）
const VIEW_MAX = 30 * 1024 * 1024; // 30MB まで
const VIEW_TYPES = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  pdf: 'application/pdf', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8', log: 'text/plain; charset=utf-8',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav'
};
// Dropbox が PDF や HTML に変換して見せてくれる種類
const PREVIEW_TYPES = /^(docx?|docm|dotx?|odt|rtf|pptx?|pps[xm]?|potx?|odp|key|pages|xlsx?|xlsm|ods|numbers|ai|eps|psd|tiff?|heic|bmp)$/;
const asciiArg = o => JSON.stringify(o).replace(/[\u007f-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
async function dbxContent(env, endpoint, arg) {
  const token = await dbxAccess(env), root = await dbxPathRoot(env, token);
  const r = await fetch('https://content.dropboxapi.com/2/' + endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Dropbox-API-Arg': asciiArg(arg), ...(root ? { 'Dropbox-API-Path-Root': root } : {}) } });
  if (!r.ok) { const t = await r.text().catch(() => ''); console.error('dropbox content', endpoint, r.status, t.slice(0, 300)); throw Object.assign(new Error('dropbox ' + r.status), { code: /not_found/.test(t) ? 'not_found' : /unsupported|in_progress/.test(t) ? 'unsupported' : 'upstream', status: r.status }); }
  return r;
}
async function dbxView(env, path, cors) {
  if (!path || !dbxAllowed(env, path)) return json({ error: 'forbidden', message: 'このファイルは開けません。' }, cors, 403);
  const meta = await dbxApi(env, 'files/get_metadata', { path });
  if (meta['.tag'] !== 'file') return json({ error: 'not_file', message: 'ファイルではありません。' }, cors, 400);
  const ext = String(meta.name || '').toLowerCase().split('.').pop();
  const head = (type, kind) => ({ ...cors, 'Content-Type': type, 'Content-Disposition': 'inline', 'Cache-Control': 'private, max-age=300', 'X-View-Kind': kind, 'Access-Control-Expose-Headers': 'X-View-Kind' });
  try {
    if (VIEW_TYPES[ext]) {
      if ((meta.size || 0) > VIEW_MAX) return json({ error: 'too_large', message: 'ファイルが大きいため、ポータルの中では表示できません。新しいタブで開いてください。' }, cors, 413);
      const r = await dbxContent(env, 'files/download', { path });
      const kind = /^image/.test(VIEW_TYPES[ext]) ? 'image' : ext === 'pdf' ? 'pdf' : /^text/.test(VIEW_TYPES[ext]) ? 'text' : /^video/.test(VIEW_TYPES[ext]) ? 'video' : 'audio';
      return new Response(r.body, { headers: head(VIEW_TYPES[ext], kind) });
    }
    if (PREVIEW_TYPES.test(ext)) {
      if (/^(tiff?|heic|bmp|psd|ai|eps)$/.test(ext)) {
        const r = await dbxContent(env, 'files/get_thumbnail_v2', { resource: { '.tag': 'path', path }, format: 'jpeg', size: 'w2048h1536', mode: 'fitone_bestfit' });
        return new Response(r.body, { headers: head('image/jpeg', 'image') });
      }
      const r = await dbxContent(env, 'files/get_preview', { path });
      const type = (r.headers.get('Content-Type') || '').toLowerCase();
      if (type.includes('pdf')) return new Response(r.body, { headers: head('application/pdf', 'pdf') });
      if (type.includes('html')) return new Response(r.body, { headers: head('text/html; charset=utf-8', 'html') });
      return json({ error: 'unsupported', message: 'このファイルはポータルの中では表示できません。新しいタブで開いてください。' }, cors, 415);
    }
  } catch (e) {
    if (e.code === 'unsupported') return json({ error: 'unsupported', message: 'このファイルはポータルの中では表示できません。新しいタブで開いてください。' }, cors, 415);
    throw e;
  }
  return json({ error: 'unsupported', message: 'この種類のファイルはポータルの中では表示できません。新しいタブで開いてください。' }, cors, 415);
}
