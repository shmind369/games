# 親フォルダーと共通のモデルを page/ へコピーする
cd "$(dirname "$0")"; for f in GojoBridge_Set benkei ushiwakamaru naginata; do cp ../page/$f.glb page/; done; mkdir -p anim/snd anim/v out
