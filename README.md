# かろやか｜毎日の体重ノート

日本語の体重管理Webアプリです。`dist/` を静的Webサーバーで配信すると利用できます。

## 機能

- 日付ごとの体重（小数第1位）の保存・編集・削除
- 暦上の前日との比較。減少時は褒めるメッセージ、増加時は理由かメモの入力
- 7日・30日・90日・全期間のグラフ
- 月別カレンダー、記録ノート
- サンプルを分離したデモ、CSV書き出し
- スマートフォン・パソコン対応

記録は利用中のブラウザの localStorage に保存します。サーバーへの体重送信や端末間同期はありません。ブラウザのデータ削除で記録も消えるため、必要に応じてCSVを保存してください。

## ローカル実行

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

`http://127.0.0.1:4173` を開きます。

## 検証

```sh
node --test tests/core.test.mjs
node --check dist/app.mjs
```

## Vercel

GitHubリポジトリをVercelへインポートし、Framework PresetをOtherに設定します。配信ディレクトリは `dist`（vercel.jsonで指定済み）です。
