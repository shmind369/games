# 通し版 v10

冒頭 OP01〜OP11(48秒)+ 決闘 01〜24(142秒)。30コマ/秒、体力ゲージなし。

| 場所 | 内容 |
|---|---|
| `opening/anim/motion.mjs` | 冒頭の動きとカメラ |
| `opening/page/stage.json` | 冒頭のカット割り、月と照明 |
| `opening/stage_se.json` | 効果音を作るときの時刻(場所の文字を2秒延ばす前)。`sound.py` が2秒分を足す |
| `duel/anim/part3.mjs`, `kit.mjs` | 決闘の動き、カメラ、当たりの時刻 / 姿勢と技の一覧 |
| `duel/anim/edit06.json`, `edit21.json`, `edit23.json` | 2人用モーションエディタで直した動き。`edit.mjs` で重ねる |
| `duel/anim/sfx10.py`, `sound.py` | 決闘の効果音 / 冒頭とつなぎ、虫の声を重ねる |
| `review/cuts.json`, `review/edit/` | 確認用映像のカット表 / 2人用モーションエディタで開ける決闘の各カット |

## 使い方

親フォルダーで `npm install` のあと、`bash build.sh` に `prepare`、`bake`、`sound`、`movie`、`review` を順に渡します。

背景の虫の声は、公開してよい音源か分からないため入れていません。30秒・48kHz・ステレオのWAVを `v10/bg.wav` に置いてから `sound` を実行します。

## 覚え書き

- `edit21.json` の弁慶(左のつま先が68コマで回っている)は使わず、牛若丸だけを重ねる。
- CUT23は、足がすねを通り抜けないよう、64〜91コマの左足を最大12cm手前へ寄せている(`part3.mjs` の `push`)。`review/edit/Duel_Cut23.json` は寄せる前。
