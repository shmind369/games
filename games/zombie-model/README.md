# ZOMBIE MODEL (Prototype v0.1)

参考画像のゾンビを、NPC GENERATOR と同じ骨格・同じ作り方(パーツの組み合わせ)で作った3Dモデルです。

- URL: https://shmind369.github.io/games/games/zombie-model/
- モデル: `assets/zombie.glb`(スキンメッシュ1つ + 骨19本。NPC GENERATOR / NPC FIGHTERS と同じ骨格)
- モーション: `Idle`(待機・ふらふら)、`Walk`(足を引きずって歩く)
- 見た目: やせた体、緑がかった肌、くぼんだ光る目、開いた口と歯、ぼさぼさの髪、
  破れた半袖シャツ(シミ付き)、裾の破れた七分丈ズボン、裸足、腕や脚のあざ・傷

## 作り直し方

```
node games/zombie-model/tools/build.mjs
```

形や色は `tools/zombie-lib.js` にまとまっています(NPC GENERATOR の `tools/part-lib.js` の部品を使用)。
