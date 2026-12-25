# sheet.sh 出力png 列数 幅 dir → 並べた画像
montage -label '%t' $(ls $4/*.jpg) -tile $2x -geometry $3x+2+2 -background '#222' -fill white $1
