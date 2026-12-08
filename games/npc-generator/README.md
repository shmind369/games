# NPC GENERATOR (Prototype v0.1)

柔らかいデフォルメ3Dキャラクターのパーツを組み合わせてNPCを自動生成するWebアプリ(Three.js製、スマホ縦画面対応)。
素材はすべてこのリポジトリ内でプログラム生成したオリジナルです。

## 男性・女性

体格パーツ(`body`)は 女性・標準 / 女性・がっしり / 男性・標準 / 男性・がっしり の4種。男性の体は肩幅と胸板が広く、腰が細く、首・腕・脚が太い作りです。
衣装・マフラーは `Stout`(がっしり)と `Male`(男性)の2つのモーフターゲットを持ち、体格パーツの `fit` に合わせて体に沿います。男性向けに髪(ツンツン・刈り上げ)、あごひげ、衣装(旅の若者のシャツ)を追加。
組み合わせルール(`excludes`)で、ワンピースは男性の体に、あごひげは女性の体に付きません(ランダム生成・手動選択とも)。

## 顔と衣装のバリエーション

- **頭部**: まる顔 / 面長 / 角あご に、ハート顔(広い額と小さなあご)・ほおぶくれ・シャープ顔(V字のあご)を追加。耳はすべての頭部で同じ大きさ・形(標準の耳)に統一。耳は人間に近い控えめな大きさで、頭に沿って寝かせ、上端だけ少し外へ傾けて軽い尖りを残している。
- **目**: ぱっちり / きりっと / つぶら に、たれ目・ジト目・きらきらを追加。**眉**: 太眉 / 細眉 に、たれ眉・きりっと眉・ちょん眉を追加。
- **衣装**: チュニック / ワンピース / オーバーオール / 旅の若者のシャツ に、賢者のローブ・ベストとシャツ・旅人のケープ・夏のタンクトップを追加(すべて `Stout` / `Male` のモーフで体格に追従)。
- ワンピースのスカート前面にあった白い楕円(エプロン)は削除した。

## 構成

```
index.html / app.js        アプリ本体(組み立てエンジン + UI)
assets/
  rig.json                 共通骨格(ボーン名・階層・基準姿勢)
  config.json              カテゴリ・タブ・カラースロットの定義(手で編集)
  manifest.json            config.json + 素材一覧(自動生成)
  body/ heads/ eyes/ brows/ hair/ clothes/ accessories/   パーツGLB
tools/
  part-lib.js              オリジナル素材の生成定義
  build-assets.mjs         GLBを生成して manifest を更新
  update-manifest.mjs      assets/ 以下を走査して manifest.json を再生成
```

## パーツを追加する

1. 共通骨格(`assets/rig.json` と同じボーン名・基準姿勢)にスキニングしたGLBを、該当フォルダに置く。
   - スキニングしていないメッシュは、manifestの `bone`(省略時 `Head`)に追従します。
2. `node tools/update-manifest.mjs` を実行する(プログラムの改修は不要)。

GLBのノード extras に `npcPart` を入れておくと、表示名やルールがmanifestへ反映されます。

```json
{ "id": "acc_01", "name": "バンダナ", "excludes": { "hair": ["hair_03"] }, "fit": {}, "weight": 1 }
```

- `excludes`: 組み合わせ制限(ランダム生成では除外、手動選択時は相手側を自動で差し替え)
- `fit`: 体格パーツが他パーツに適用するモーフ(例: がっしり体型は衣装の `Stout` モーフを1にする)
- `weight`: ランダム生成の出現率

色は `config.json` の `colors` で「スロット → マテリアル名」を定義します(`Skin`, `Hair`, `Iris`, `Cloth_Main`)。
読み込んだ素材のマテリアルは複製してから色を変えるので、元データは変わりません。

## NPC設定(JSON)

```json
{ "id": "NPC-04821", "seed": 4821, "body": "body_01", "head": "head_02", "eyes": "eyes_01", "brows": "brows_01",
  "hair": "hair_03", "clothes": "clothes_02", "accessory": "none",
  "skinColor": "#E8B995", "hairColor": "#563B2B", "eyeColor": "#4A3326", "clothColor": "#4F7FB8" }
```

URLの `#` の後ろに上記JSONを置いて開くと、そのNPCで起動します。GLB出力にも同じ設定が `NPC_Root` の extras として入ります。

## 素材を作り直す

`node tools/build-assets.mjs`(Playwright + Chromium が必要)
