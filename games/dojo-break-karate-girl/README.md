# 破球道場 空手ガール版

`games/dojo-break/`(元の破球道場)のキャラクターだけを空手ガール(GiGirl)に置き換えた版。

- `game.js` … 元のゲーム部分を取り出して整形したもの。変更箇所には `girl` と書いてある
- `girl.js` … 元の人形の手足の位置に合わせて、モデルのボーンを動かす。体の大きさは `BODY`(1.2倍)
- `girl.glb` … GiGirl_lite.glb をゲーム用に軽くしたもの(輪郭線はメッシュを持たず `girl.js` で描く)
- `punch.json` … 正拳突きのモーション(モーションエディタの形式、左の突き)。右は `girl.js` で左右反転する。差しかえれば突きが変わる(腕が伸び切るキーは `PUNCH_FRAME`)
- `vendor/` … three.js r169(MIT、`THREE-LICENSE.txt`)
