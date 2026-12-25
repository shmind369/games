# 戦国武将7人(モデル・リグ・モーション)

織田信長 / 柴田勝家 / 丹羽長秀 / 木下藤吉郎 / 明智光秀 / 徳川家康 / 池田勝正

- `models/` … モーションなしのモデル(T字姿勢、骨52〜53本、表情7種)。`Seven_blend.zip` は Blender 用
- `motions/` … 刀身つき・モーション入りのモデルと確認動画
  - `Idle` 3秒ループ / `Walk` 1.06秒ループ(その場歩き。前へ進めるなら秒速約0.9m) / `Draw_Slash` 3.2秒・1回(Root が約85cm前進)
- `src/` … 作り直し用の元データ

## 作り直し方

必要なもの: Node.js、Python 3 と `pip install bpy==5.3.1 numpy scipy pillow`。`src/` で `npm install` を実行してから:

```
bash go.sh katsuie            # 体を作る → Katsuie_Sword.glb
node mot/bake.mjs katsuie     # 動きを付ける → Katsuie_Motion.glb
python3 mot/chk.py Katsuie    # 床へのめり込みと足の滑りを調べる
```

人物名: nobunaga katsuie nagahide tokichiro mitsuhide ieyasu katsumasa。Python の場所は `PYTHON=` で指定できる。

- `chars.py` 色と髪・ひげの種類 / `geo.py` 形 / `paint.py` 柄 / `tex.js` 表情 / `mot/clips.mjs` 動き
- `base_geo.py` と `base_paint.py` は信長の元データ。ほかの6人もこれを流用している
- `poses.sh` `shots.js` `mot/strip.js` `mot/lineup.js` は確認用の画像を撮る(Playwright が必要)
- `models/` のファイルは刀身を足す前のもの。今の `src/` で作ると刀身つきになる

## 後で直す点

- 脚を開くと正面の草摺が横に広がる
- 信長の刀身は元の鞘に合わせて約46cm(ほかは約63cm)
- 納刀の動きはまだない
- モーションエディタでの読み込みは未確認
