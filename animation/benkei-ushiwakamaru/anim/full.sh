cd "$(dirname "$0")"; mkdir -p v
for r in "0 620 a" "620 1080 b" "1080 1440 c" "1440 1800 d"; do set -- $r; node movie_part.js 1920 1080 $1 $2 v/$3.mp4 & done; wait
printf "file '%s'\n" a.mp4 b.mp4 c.mp4 d.mp4 > v/l.txt
ffmpeg -v error -y -f concat -i v/l.txt -loop 1 -framerate 30 -t 60 -i telop.png -filter_complex "[1]fade=in:st=4.25:d=0.4:alpha=1,fade=out:st=5.75:d=0.25:alpha=1[t];[0][t]overlay=enable='between(t,4,5.99)':shortest=1,fade=in:st=0:d=0.7,fade=out:st=59.6:d=0.4,format=yuv420p" -c:v libx264 -preset fast -crf 19 -movflags +faststart v/Benkei_vs_Ushiwakamaru_Opening.mp4; ffprobe -v error -show_entries stream=nb_frames,duration,width,height,r_frame_rate -of csv v/Benkei_vs_Ushiwakamaru_Opening.mp4
