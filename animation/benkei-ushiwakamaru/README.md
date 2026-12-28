# 弁慶 VS 牛若丸 3Dアニメーション 制作データ

オープニング(カット01〜12、60秒)と第一の攻防(カット13〜20、30秒)の動きを編集するための元データです。どちらも30コマ/秒です。

| 場所 | 内容 |
|---|---|
| `anim/motion.mjs` | カット03〜11の動きとカメラ |
| `anim/fight.mjs` | カット12の殺陣、カメラ、斬撃・砂ぼこり・打撃の光のタイミング |
| `anim/part2.mjs` | カット13〜20の動き、カメラ、軌跡・砂ぼこり・速さの線・汗のタイミング |
| `anim/rig.mjs` | 骨の計算(手足の届き、薙刀の握り、髪や帯の揺れ) |
| `anim/bake.mjs` | 動きをGLBに焼き込む |
| `anim/movie_part.js`, `full.sh`, `full_part2.sh` | 動画の書き出し(前半、後半) |
| `anim/sfx.py`, `sfx2.py`, `ev.mjs`, `ev_part2.mjs` | 効果音の合成(前半、後半)と、音の時刻に使う動きの計測 |
| `anim/Flute0.glb`, `telop.png` | 笛、カット02のテロップ(書体は Yuji Syuku) |
| `page/` | 確認ページ、軽量版モデル、舞台セット、基本ポーズ(`poses.js`)、絵コンテ |
| `models/` | フル版モデル |
| `stage/` | 舞台セットの生成元。`stage.json` が月・照明・カメラの設定 |

## 決闘(24カット、2分30秒)

`duel/` は、カット12の最初の接触の手前から作り直した新しい殺陣です。カット番号は絵コンテに合わせて01から振り直しています。上の表のカット12〜20は、比較のために残してあります。

| 場所 | 内容 |
|---|---|
| `duel/anim/part3.mjs` | 24カットの殺陣、カメラ、火花・残像・体力の減り・音の時刻 |
| `duel/anim/kit.mjs` | 姿勢と薙刀の技の一覧。足の踏みかえは自動 |
| `duel/anim/hud.py` | 体力ゲージの画面(Yuji Syuku の書体が必要) |
| `duel/anim/sfx3.py` | 効果音 |
| `duel/page/` | 確認ページ。`props.js` は欄干の行灯(舞台セットのGLBには入っていない) |

```
npm run duel:bake    # 動きを作る
npm run duel:sound   # 効果音を作る
npm run duel:movie   # 動画を書き出す
npm run duel:test    # 確認ページのテスト
```

### 決闘の更新と確認用映像

- カット04(速い走り込み)とカット06(左インローキック)を作り直しました。カット06の牛若丸は、2人用モーションエディタで直したキー `duel/anim/edit/cut06.json` を `duel/anim/edit.mjs` で重ねています。
- `duel/review/` は、確認用映像のカット表(`cuts.json`)と、2人用モーションエディタで開ける各カットの動き(`edit/`)です。オープニングのカット表は `full/cuts_opening.json`(番号は OP01〜OP11)。
- 番号入りの映像は `python3 ../../tools/review-overlay/review.py render duel/review/cuts.json 完成映像.mp4` で作ります。

## 最新の通し版 v10(3分10秒、体力ゲージなし)

`v10/` が今の完成版です。冒頭11カット(48秒)と決闘(142秒)を1本にしています。上の `anim/` と `duel/` は、比較のために残した前の版です。詳しくは `v10/README.md`。

## 使い方

```
npm install
npm run bake        # page/ に動き入りGLBと camera.json を作る(確認ページと動画に必要)
npm run bake:full   # out/ にフル版を作る
npm run movie       # anim/v/ にMP4を書き出す(ffmpeg が必要)
npm run movie:part2  # カット13〜20のMP4(音なし)
npm run sound:part2  # anim/snd/ にカット13〜20の効果音(numpy と scipy が必要)
npm test            # 確認ページのテスト
```

動画の書き出しとテストには Playwright と Chromium が別に必要です。Claude Code のクラウド環境には最初から入っています。ほかの環境では次で入れます。

```
npm install --no-save playwright && npx playwright install chromium
```

確認ページは `page/` を簡易サーバーで開いてください。
舞台セットを作り直すときは `stage/` で `python3 build.py` を実行し、できた `GojoBridge_Set.glb` を `page/` へコピーします(numpy と Pillow が必要)。

## きまり

- 単位はメートル、Yが上、床の上面が y=0。橋の向きがZ軸、月と町は+X側。
- 顔の切り替え(目の開閉など)は値を0か1だけで使う。間の値にすると顔が崩れる。
- カット12の終わり: 弁慶が画面左、牛若丸が画面右で構え直した状態。カット13以降は絵コンテに合わせ、牛若丸が画面左(-Z側)、弁慶が画面右(+Z側)。

## 後で直す予定

- 殺陣の速い場面の足の滑り(最大14cmほど)と、手の届き
- カット09と12、カット12と15で左右が入れ替わる点
- 目が一瞬で開く点(半開きのまぶたがモデルにない)
- 音
