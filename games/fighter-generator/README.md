# FIGHTER GENERATOR (Prototype v0.1)

顔・髪型・体格・腕・脚・手・衣装を組み合わせて、格闘ゲーム向けのオリジナル格闘家を作る3Dツール(Three.js製、スマホ縦画面対応)。
素材はすべてこのリポジトリ内でプログラム生成したオリジナルです。

## しくみ

- **共通リグ**: `assets/rig.json`。人型21ボーン(Hips / Spine / Chest / Neck / Head / 左右 Shoulder・UpperArm・LowerArm・Hand・UpperLeg・LowerLeg・Foot・Toes)。レストポーズはAポーズ。
- **パーツ**: すべて共通リグにスキニングしたGLB。衣装も同じ骨格に追従し、頭部・髪・目は Head ボーンに接続。
- **体格**: 7つのパラメータ(身長・肩幅・胴体の厚み・腕の太さ・脚の長さ・筋肉量・体重)を -1〜+1 で調整。
  - ボーンのレスト位置を `rig.json` の `deltas`(パラメータごとの線形オフセット)で動かし、
  - 各パーツには同名のモーフターゲットがあり、「ボーンの移動だけでは足りない形の変化」だけを持つ。
  - バインド行列は標準体型のまま固定なので、どの体格でも関節位置とスキニングが一致し、同じモーション(構え・Tポーズ)がそのまま使える。
- **胴体の種類**: 逆三角・ずんどうは衣装側の `Torso_V` / `Torso_Stocky` モーフで衣装の形も合わせる(パーツの `fit`)。
- **体格タイプ**: 標準型・軽量型・重量型・筋肉質型は `config.json` のパラメータプリセット。

## 構成

```
index.html / app.js     アプリ本体(組み立て・体格・ポーズ・保存・GLB出力)
assets/
  config.json           カテゴリ・体格パラメータ・体格タイプ・カラー・格闘スタイル(手で編集)
  manifest.json         config + 素材一覧(自動生成)
  rig.json              共通リグ + 体格パラメータのボーンオフセット(自動生成)
  heads/ eyes/ brows/ hair/ torso/ arms/ legs/ hands/ outfits/   パーツGLB
tools/
  part-lib.js           リグ・パーツの生成定義
  build-assets.mjs      rig.json と GLB を生成して manifest を更新
  update-manifest.mjs   assets/ を走査して manifest.json を再生成
```

## パーツを追加する

`assets/rig.json` と同じボーン名・Aポーズでスキニングしたモデルを、該当フォルダにGLBとして置いて `node tools/update-manifest.mjs`。
体格に追従させるには、パラメータ名(`height` など)のモーフターゲットを持たせます(無くても骨格には追従します)。
ノード extras の `fighterPart` に `{id, name, fit, styles}` を入れると、表示名やスタイルの相性が反映されます。

## キャラクターデータ(JSON)

保存するのはパーツ構成・体格・カラー・格闘スタイル・シードだけです(3Dモデルは複製しません)。

```json
{ "id": "FTR-04821", "seed": 4821, "rig": "humanoid-v1",
  "parts": { "head": "head_01", "eyes": "eyes_03", "...": "..." },
  "bodyType": "muscular", "body": { "height": 0.15, "shoulder": 0.8, "...": 0 },
  "colors": { "skinColor": "#D9A07A", "...": "#..." },
  "style": "karate", "name": "", "school": "" }
```

GLB出力には、メッシュ・スキン・共通リグ(Aポーズ)・体格のモーフ値と、`Stance`(構え)・`TPose` のアニメーションが入ります。

## 素材を作り直す

`node tools/build-assets.mjs`(Playwright + Chromium が必要)
