# 破球道場 空手ガール版

`games/dojo-break/`(元の破球道場)のキャラクターだけを空手ガール(GiGirl)に置き換えた版。

- `game.js` … 元のゲーム部分を取り出して整形したもの。変更箇所には `girl` と書いてある
- `girl.js` … 元の人形の手足の位置に合わせて、モデルのボーンを動かす。体の大きさは `BODY`(1.2倍)
- `girl.glb` … GiGirl_lite.glb をゲーム用に軽くしたもの(輪郭線はメッシュを持たず `girl.js` で描く)
- `motions/` … 突きと蹴りのモーション(モーションエディタの形式)。`punch.json` は左、`highkick.json`・`lowkick.json` は右の技で、反対側は `girl.js` で左右反転する。差しかえれば技が変わる(手足が伸び切るキーや当てる所は `girl.js` の `MOVES`)
- `vendor/` … three.js r169(MIT、`THREE-LICENSE.txt`)
