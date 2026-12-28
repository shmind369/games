# bash build.sh prepare|bake|sound|movie|review   (先に親フォルダーで npm install)
set -e; cd "$(dirname "$0")"; H=$PWD; O=$H/opening; D=$H/duel
case "$1" in
prepare) for p in opening duel; do for f in GojoBridge_Set benkei ushiwakamaru naginata; do cp ../page/$f.glb $p/page/; done; mkdir -p $p/anim/v/c $p/anim/snd; done; mkdir -p duel/anim/snd10 opening/b12; cp opening/page/poses.js opening/b12/;;
bake) (cd $O/anim; node bake.mjs 03 04 05 06 07 08 09 10 11; OUT=$O/b12/ node bake.mjs > /dev/null); (cd $D/anim; node bake.mjs; python3 blur6.py);;
sound) (cd $O/anim; node ev.mjs; python3 sfx.py) & (cd $D/anim; node ev3.mjs; python3 sfx10.py) & wait; python3 sound.py;;
movie) for p in opening duel; do (cd $p/anim; python3 -c "
import json
for c in json.load(open('../page/stage.json'))['cuts']: print(round(c['t'][0]*30),round(c['t'][1]*30),'v/c/%s.mp4'%c['id'])" | xargs -P4 -L1 node movie_part.js 1920 1080); done
  mkdir -p out; for p in opening duel; do for f in $H/$p/anim/v/c/*.mp4; do echo "file '$f'"; done; done > out/list.txt
  ffmpeg -v error -y -f concat -safe 0 -i out/list.txt -loop 1 -framerate 30 -t 10 -i opening/anim/telop.png -i full.wav -filter_complex "[1:v]fade=in:st=4.25:d=0.4:alpha=1,fade=out:st=7.65:d=0.35:alpha=1[t];[0:v]fps=30[j];[j][t]overlay=enable='between(t,4,7.99)':eof_action=pass,fade=t=in:d=0.7,fade=t=out:st=189.167:d=1,format=yuv420p[v]" -map "[v]" -map 2:a -t 190.16667 -c:v libx264 -preset fast -crf 21 -c:a aac -b:a 256k -movflags +faststart out/Full_v10.mp4;;
review) python3 ../../../tools/review-overlay/review.py render review/cuts.json out/Full_v10.mp4 --out out;;
esac
