# NPC FIGHTERS (Prototype v0.1)

格闘家(男性)をランダム生成するWebアプリ。[NPC GENERATOR](../npc-generator/) の仕組み(共通骨格にスキニングしたGLBパーツの組み合わせ、組み合わせルール付きランダム生成、JSON保存/再現、GLB出力)をそのまま使っている。構え(ポーズ)はまだない。

(既存の [FIGHTER GENERATOR](../fighter-generator/)(パラメータで体格を作るツール)とは別のツールです。)

URL: https://shmind369.github.io/games/games/npc-fighters/

## 流派

| 流派 | 道着・装備 | 流派専用のパーツ |
|---|---|---|
| 空手家 | 空手着 / 空手着・半袖(帯の結び目と垂れ、裸足) | 鉢巻・バンテージ・モヒカン |
| ボクサー | トランクス / ロングトランクス(ベルト・サイドライン・ハイカットシューズ・グローブ) | モヒカン |
| 中国拳法 | 功夫服 / 功夫服・袖なし(立て襟・チャイナボタン・帯・裾を絞ったズボン・布靴) | 辮髪・鉢巻・バンテージ |

- パーツの `styles` に流派を書くと、その流派のときだけ出る(書かないパーツはどの流派でも出る)。
- 色(道着・帯・ズボンなど)は流派ごとの配色(`styleOptions`)からランダムに選ぶ。空手着は白が多め、帯は黒が多め。
- 「STYLE」タブで流派を切り替えると、顔と体格はそのままで、装備などが流派に合うものに替わる。

## 体格

標準 / 細マッチョ / 筋肉質 / 重量級。NPC GENERATOR の体の式に `mu`(筋肉: 肩・胸が広く腕が太い)と `fat`(重量級のおなか)を追加して作っている(NPC側の結果は変わらない)。
装備は `Muscle` と `Heavy` の2つのモーフを持ち、体格パーツの `fit`(細マッチョは Muscle 0.5)に合わせて体に沿う。

## URLで使う

- `index.html?style=karate` / `?style=boxing` / `?style=kungfu` … その流派だけをランダム生成
- `index.html?seed=123` … 番号123の格闘家(`?seed=123&style=boxing` でボクサー版)
- `index.html#{...JSON...}` … 保存したJSONそのもの(編集後の状態も再現)。「保存」ダイアログの「URLをコピー」で作れる。

## 構成

```
index.html / app.js        アプリ本体(NPC GENERATORのエンジン + 流派)
assets/
  config.json              流派・カテゴリ・タブ・カラースロット(手で編集)
  manifest.json            config.json + パーツ一覧(自動生成)
  rig.json, body/ heads/ eyes/ brows/ hair/ clothes/ accessories/
tools/
  fighter-lib.js           格闘家パーツの定義(../npc-generator/tools/part-lib.js の部品を使う)
  build.html / build.mjs   GLBを生成して manifest を作る: node tools/build.mjs (Playwright + Chromium が必要)
```

three.js などのライブラリと、絵の目の画像は NPC GENERATOR のもの(`../npc-generator/vendor/`, `../npc-generator/tools/eye-tex/`)を共用している。
