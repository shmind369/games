# 決闘(カット01〜24、2分30秒)の動画。先に npm run duel:bake と duel:sound。HUD付きには Yuji Syuku の書体が必要(YUJI=書体の場所)
cd "$(dirname "$0")"; mkdir -p v; rm -f v/p*.mp4; : > v/l.txt
for i in $(seq 0 14); do f=$(printf 'p%02d' $i); echo "file '$f.mp4'" >> v/l.txt; echo "$((i*300)) $((i*300+300)) v/$f.mp4"; done | xargs -P4 -L1 node movie_part.js 1920 1080
F="fade=t=in:d=0.5,fade=t=out:st=149:d=1,format=yuv420p"; X="-c:v libx264 -preset medium -crf 19 -c:a aac -b:a 192k -movflags +faststart"
python3 hud.py && ffmpeg -v error -y -f concat -i v/l.txt -i v/hud.mov -i snd/mix.wav -filter_complex "[0:v][1:v]overlay=0:0,$F[v]" -map "[v]" -map 2:a $X v/duel_hud.mp4
ffmpeg -v error -y -f concat -i v/l.txt -i snd/mix.wav -vf "$F" $X v/duel_nohud.mp4
