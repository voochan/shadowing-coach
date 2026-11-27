# Shadowing Coach — 引き継ぎメモ

ユーザー（日本人、日本語で簡潔・結論先に）が iPhone だけで英語シャドーイングを練習するための自作アプリ。
有料サービス（シャドテン）の代替。コードはすべて Claude が書く方針。

## 決定事項
- iPhone の Safari（ホーム画面に追加した PWA）だけで使う
- 教材は TED（URL から自動取り込み、手動登録も可）
- 採点は Azure AI Speech の Pronunciation Assessment（参照テキスト付き・連続認識、ブラウザ側で SDK 実行）
- 添削文は Claude API（`app/api/feedback`、既定モデル `claude-sonnet-5-5`、環境変数 ANTHROPIC_MODEL で変更可）
- 教材・録音・履歴は iPhone 内の IndexedDB のみ（サーバーに保存しない）
- 見た目：深い紺のグラデーション＋波形の背景、すりガラスのカード、常にダーク表示
- 公開先は Vercel。環境変数 AZURE_SPEECH_KEY / AZURE_SPEECH_REGION / ANTHROPIC_API_KEY / APP_PASSCODE（必須）

## 主要ファイル
- `components/Practice.jsx` 練習画面（再生・ループ・速度・録音・結果・履歴・位置調整）
- `components/AddMaterial.jsx` 教材登録（TED 自動取り込み＋手動）
- `lib/recorder.js` マイクを一度だけ起動して保持し、16kHz WAV を作る（iOS で再生が止まる問題の回避）
- `lib/assess.js` Azure 評価の実行、LCS による単語アラインメント（脱落・弱い語・苦手音素・開始遅れ）
- `lib/ted.js` + `app/api/ted` + `app/api/ted-media` TED のページから Transcript と mp4 URL を取得、動画は 3.5MB ずつ中継（Vercel の 4.5MB 上限対策、中継先は TED ドメインのみ）

## 未検証（最初に実機で確認すること）
- TED の実ページからの取り込み：`__NEXT_DATA__` の構造は推測。キー名で深く探す作り。失敗したら実ページの構造を見て直す
- Azure / Claude の実 API 呼び出し（キーなしでビルドまでしか確認していない）
- iOS Safari での「再生しながら録音」（イヤホン使用、AirPods は音質低下あり）

## 今後の候補
- AI 生成の仕事英語教材（TTS）、苦手音ドリル、週次レポート、連続日数
