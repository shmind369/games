# bash go.sh 人物 [撮影モード...]
cd "$(dirname "$0")"; export CH=$1; shift; F=$(python3 -c "from chars import C;print(C['file'])"); [ $CH = nobunaga ] && true || node tex.js || exit 1
timeout 400 ${PYTHON:-python3} build.py > log_$CH.txt 2>&1; grep -E "Error|Traceback|line |^\[" log_$CH.txt | grep -v Draco | tail -${TL:-3}
for m in "$@"; do node shots.js $PWD/${F}_Sword.glb p_${CH}_$m.png $m & done; wait
