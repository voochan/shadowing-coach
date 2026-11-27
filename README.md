# Shadowing Coach（TED × AI 添削）

iPhone の Safari で動くシャドーイング練習アプリ。TED の音声と Transcript を登録し、
段落ごとにシャドーイングを録音すると、Azure の発音評価で採点し、Claude が日本語で添削します。

- 教材・録音・履歴は **iPhone 内（IndexedDB）にだけ保存**。サーバーには残りません
- 費用は API の従量課金のみ（Azure Speech は無料枠あり、Claude は 1 回あたり数セント未満の見込み）

## 構成

| ファイル | 役割 |
| --- | --- |
| `components/Practice.jsx` | 練習画面（再生・ループ・速度・録音・結果・履歴） |
| `lib/recorder.js` | マイク録音（16kHz WAV） |
| `lib/assess.js` | Azure 発音評価の実行と、お手本との単語突き合わせ |
| `lib/transcript.js` | TED の Transcript を段落に分割 |
| `app/api/token/route.js` | Azure の一時トークン発行（キーはサーバー側だけ） |
| `app/api/feedback/route.js` | Claude による添削・音変化の解説 |
| `app/api/ted/route.js` | TED のURLからタイトル・Transcript・動画URLを取得 |
| `app/api/ted-media/route.js` | TED の動画を3.5MBずつ中継（TED のドメインのみ） |

## セットアップ（初回のみ）

### 1. API キーを用意する
1. **Azure**：portal.azure.com →「Speech サービス」を作成（価格レベル Free F0 で可）→「キーとエンドポイント」でキー1とリージョン（例 `eastus`）を控える
2. **Anthropic**：console.anthropic.com → API Keys でキーを作成（クレジットのチャージが必要）

### 2. GitHub に置いて Vercel に公開する
1. GitHub で新しいリポジトリ（Private 推奨）を作り、このフォルダの中身をアップロード
2. vercel.com に GitHub でログイン →「Add New → Project」→ そのリポジトリを Import
3. **Environment Variables** に以下を設定して Deploy

| 名前 | 値 |
| --- | --- |
| `AZURE_SPEECH_KEY` | Azure のキー |
| `AZURE_SPEECH_REGION` | Azure のリージョン（例 `eastus`） |
| `ANTHROPIC_API_KEY` | Anthropic のキー |
| `APP_PASSCODE` | 好きな合言葉（他人に API を使われないため。必ず設定） |
| `ANTHROPIC_MODEL` | 任意。既定は `claude-sonnet-5-5` |

### 3. iPhone のホーム画面に追加
1. Safari で Vercel の URL を開く → 共有ボタン →「ホーム画面に追加」
2. ホーム画面のアイコンから開き、「設定」で `APP_PASSCODE` を入力
3. 以後は**必ずホーム画面のアイコンから**使う（Safari のタブとはデータの保存場所が別）

## 教材（TED）の登録

### 自動（おすすめ）
「＋ 教材」→ TED のトークURL（https://www.ted.com/talks/...）を貼って「取り込む」。タイトル・Transcript（段落の開始時刻つき）・動画（一番軽い画質）をまとめて取り込む。18分のトークで数十MB程度。
- TED のページ構造が変わると失敗することがある。その場合は下の手動登録を使う

### 手動
1. iPhone の Safari で ted.com のトークを開く →「Share」→「Download」→ MP4 を保存（ファイル App の「ダウンロード」に入る）。ダウンロードできないトークもある
2. 同じページの「Transcript」（英語）を開き、全文を選択してコピー
3. アプリの「＋ 教材」でファイルを選び、Transcript を貼り付けて保存
   - タイムスタンプ付きならそのまま段落に分かれる
   - 付いていなければ約35語ずつに分割される。練習画面の「位置調整」で開始・終了をセット

TED Talk は CC BY-NC-ND ライセンス。個人の学習用途にとどめ、再配布はしないこと。

## 使い方（1段落ごと）
1. **▶ 聴く**（必要なら 🔁 ループ、0.8x など）でお手本を聴く
2. **音のポイント → AIに解説させる** でリンキング・脱落を確認
3. **🎙 マイクをオン**（初回だけ許可が出る）→ イヤホンを付けて **● シャドーイング録音**
4. お手本が終わると 1.5 秒後に自動で提出 → 再現率・発音・流暢さ・抑揚と、Claude の添削が出る
5. 赤（言えなかった）・黄（発音が弱い）の箇所を練習して再録音。**再現率 90% 以上で ✓**

## 注意
- **イヤホン必須**。スピーカーだとお手本の音を拾って採点が狂う
- AirPods は使えるが、録音中はマイク音質が下がる。有線イヤホンの方が評価が安定しやすい
- 段落 1 つの録音は 1 分程度までを推奨

## ローカルで動かす場合（PC）
```
cp .env.example .env.local   # 値を入れる
npm install
npm run dev
```
iPhone のマイクは HTTPS でしか動かないため、実機テストは Vercel で行う。
