# MONSTER GENERATOR (Prototype v0.1)

複数の3Dパーツをランダムに組み合わせて、予想外の姿のモンスターを「発見」するWebアプリ(Three.js製、スマホ縦画面対応)。
形状が先、設定は後。名前・生息地・食性・性格・能力は、生まれた姿を眺めてから自分で決めます。
素材はすべてこのリポジトリ内でプログラム生成したオリジナルです。

## 構成

```
index.html / app.js     アプリ本体(組み立て・モーション再生・図鑑・GLB出力)
assets/
  config.json           カテゴリ・表皮・カラースロット・図鑑の選択肢(手で編集)
  manifest.json         config + 素材一覧(自動生成)
  rigs/*.json           骨格テンプレート(ボーン・パーツ取り付け位置・待機/移動/攻撃)
  heads/ torsos/ necks/ arms/ legs/ wings/ tails/ horns/ fangs/ claws/ decos/   共通パーツGLB
tools/
  rigs.mjs              4つの骨格テンプレートの定義
  part-lib.js           オリジナル素材(パーツ)の生成定義
  build-assets.mjs      rigs と GLB を生成して manifest を更新
  update-manifest.mjs   assets/ を走査して manifest.json を再生成
```

## 骨格テンプレート

| ID | 骨格 | 構造 |
|---|---|---|
| humanoid | Humanoid | 二足歩行 |
| quadruped | Quadruped | 四足歩行 |
| insect | Insect | 多脚歩行(脚6本 + 前腕2本、胴体2節) |
| serpentine | Serpentine | 蛇型・連続胴体(7節の波打つ体) |

骨格ごとに独立したボーン階層と、`idle` / `move` / `attack` の3モーションを持ちます。共通骨格には統合していません。
パーツは対応するボーンに追従します(翼・尻尾・角・爪も同様)。

## パーツと取り付け

- パーツは剛体メッシュのGLBで、全骨格で共通のライブラリです(個体ごとに複製しません)。
- 各骨格の `slots` が「どのボーンの、どの位置・向き・大きさに、どのカテゴリのパーツを置くか」を定義し、組み合わせ時に自動配置されます。
- 角・牙・爪は、頭や手足パーツのノード extras にある `anchors`(接続位置)に自動でぶら下がります。
- パーツ側の `prefer`(向いている骨格)は、ランダム生成で選ばれやすくするだけで、他の骨格にも付きます。奇妙な組み合わせ歓迎です。

## パーツ・骨格を追加する

1. パーツ: 該当フォルダにGLBを置き、`node tools/update-manifest.mjs`。ノード extras の `monsterPart` に `{id, name, anchors, prefer, weight}` を入れておくと反映されます。
2. 骨格: `assets/rigs/` にJSONを置き、`node tools/update-manifest.mjs`。

## 個体データ(JSON)

保存するのは骨格ID・パーツ構成・大きさのばらつき・表皮・色・シード・図鑑情報だけです(3D素材は複製しません)。

```json
{ "id": "MON-04821", "seed": 4821, "rig": "quadruped",
  "parts": { "head": "head_02", "torso": "torso_03", "...": "..." },
  "scales": { "head": 1.12, "...": 1 }, "skin": "gloss",
  "colors": { "skinColor": "#6FAE5C", "...": "#..." },
  "dex": { "name": "", "habitat": "", "diet": "", "temper": "", "ability": "", "notes": "" } }
```

URLの `#` の後ろに上記JSONを置いて開くと、その個体で起動します。GLB出力にはメッシュ・ボーン階層・3つのモーションが入ります。

## 素材を作り直す

`node tools/build-assets.mjs`(Playwright + Chromium が必要)
