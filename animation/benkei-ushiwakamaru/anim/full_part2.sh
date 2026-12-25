cd "$(dirname "$0")"; mkdir -p v
for r in "1800 2040 a" "2040 2270 b" "2270 2510 c" "2510 2700 d"; do set -- $r; node movie_part.js 1920 1080 $1 $2 v/$3.mp4 & done; wait
printf "file '%s'\n" a.mp4 b.mp4 c.mp4 d.mp4 > v/l.txt
ffmpeg -v error -y -f concat -i v/l.txt -vf "format=yuv420p" -c:v libx264 -preset fast -crf 18 -movflags +faststart v/part2_silent.mp4
ffprobe -v error -show_entries stream=nb_frames,duration,width,height,r_frame_rate -of csv v/part2_silent.mp4
