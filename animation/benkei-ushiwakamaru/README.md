# 弁慶 VS 牛若丸 3Dアニメーション 制作データ

オープニング(カット01〜12、60秒、30コマ/秒)の動きを編集するための元データです。

| 場所 | 内容 |
|---|---|
| `anim/motion.mjs` | カット03〜11の動きとカメラ |
| `anim/fight.mjs` | カット12の殺陣、カメラ、斬撃・砂ぼこり・打撃の光のタイミング |
| `anim/rig.mjs` | 骨の計算(手足の届き、薙刀の握り、髪や帯の揺れ) |
| `anim/bake.mjs` | 動きをGLBに焼き込む |
| `anim/movie_part.js`, `full.sh` | 動画の書き出し |
| `anim/Flute0.glb`, `telop.png` | 笛、カット02のテロップ(書体は Yuji Syuku) |
| `page/` | 確認ページ、軽量版モデル、舞台セット、基本ポーズ(`poses.js`)、絵コンテ |
| `models/` | フル版モデル |
| `stage/` | 舞台セットの生成元。`stage.json` が月・照明・カメラの設定 |

## 使い方

```
npm install
npm run bake        # page/ に動き入りGLBと camera.json を作る(確認ページと動画に必要)
npm run bake:full   # out/ にフル版を作る
npm run movie       # anim/v/ にMP4を書き出す(ffmpeg が必要)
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
- カット12の終わり: 弁慶が画面右、牛若丸が画面左で構え直した状態。

## 後で直す予定

- 殺陣の速い場面の足の滑り(最大14cmほど)と、手の届き
- カット09と12で左右が入れ替わる点
- 目が一瞬で開く点(半開きのまぶたがモデルにない)
- 音
