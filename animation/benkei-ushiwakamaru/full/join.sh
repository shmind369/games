# カット01〜11(46秒)と決闘24カット(150秒)を1本にする
cd "$(dirname "$0")"; O=../../gojo/anim/v; D=../../gojo3/anim/v; T='setpts=PTS-STARTPTS'
sed "s#file '#file '$PWD/$D/#" $D/l.txt > d.txt
J="[0:v]trim=end_frame=120,$T[o1];[1:v]$T[q0];[2:v]$T[q1];[0:v]trim=start_frame=420,$T[o2];[3:v]trim=end_frame=100,$T[o3];[4:v]$T[q2];[5:v]$T[q3];[6:v]$T[q4];[7:v]$T[q5]"
J="$J;[8:v]split=3[a][b][c];[a]trim=end_frame=1490,$T[a1];[b]trim=start_frame=1560:end_frame=3260,$T[b1];[c]trim=start_frame=3480,$T[c1];[9:v]$T[r0];[10:v]$T[r1];[11:v]$T[r2];[12:v]$T[r3]"
J="$J;[o1][q0][q1][o2][o3][q2][q3][q4][q5][a1][r0][b1][r1][r2][r3][c1]concat=n=16:v=1,fps=30[j];[13:v]fade=in:st=4.25:d=0.4:alpha=1,fade=out:st=5.75:d=0.25:alpha=1[t];[j][t]overlay=enable='between(t,4,5.99)':shortest=1[k]"
I="-i $O/a.mp4 -i v/q0.mp4 -i v/q1.mp4 -i $O/b.mp4 -i v/q2.mp4 -i v/q3.mp4 -i v/q4.mp4 -i v/q5.mp4 -f concat -safe 0 -i d.txt -i $D/r0.mp4 -i $D/r1.mp4 -i $D/r2.mp4 -i $D/r3.mp4 -loop 1 -framerate 30 -t 196 -i telop.png -i full.wav"
F="fade=t=in:d=0.7,fade=t=out:st=195:d=1,format=yuv420p"; X="-map 14:a -c:v libx264 -preset fast -crf 21 -c:a aac -b:a 192k -movflags +faststart"
ffmpeg -v error -y $I -itsoffset 46 -i $D/hud.mov -filter_complex "$J;[k][15:v]overlay=0:0:eof_action=pass,$F[v]" -map "[v]" $X v/Benkei_vs_Ushiwakamaru_Full.mp4 &
ffmpeg -v error -y $I -filter_complex "$J;[k]$F[v]" -map "[v]" $X v/Benkei_vs_Ushiwakamaru_Full_NoHUD.mp4 & wait; echo joined
