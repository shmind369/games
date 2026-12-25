o=$1; shift; rm -rf s/$o; printf '%s\n' "$@" | xargs -P4 -d'\n' -I{} sh -c "set -- {}; node rend.js s/$o ${W:-480} ${H:-270} \$1 \$2 \$3 \$4"
montage -label '%t' $(ls s/$o/*.jpg) -tile ${C:-6}x -geometry ${G:-320}x+2+2 -background '#222' -fill white s/$o.png
