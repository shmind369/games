cd "$(dirname "$0")"
P1='[["LeftUpperArm",0,0,-1.15],["RightUpperArm",0,0,1.15],["LeftForearm",-0.25,0,0],["RightForearm",-0.25,0,0]]'
P2='[["Chest",0,0.2,0],["RightUpperArm",0,0.25,-1.0],["LeftUpperArm",0,0,-0.9],["LeftForearm",-1.2,0,0],["LeftUpperLeg",-0.6,0,0.1],["LeftLowerLeg",0.6,0,0],["RightUpperLeg",0.4,0,-0.1],["RightLowerLeg",0.3,0,0]]'
P3='[["LeftUpperLeg",-1.2,0,0.1],["LeftLowerLeg",1.3,0,0],["RightUpperArm",0,1.2,0],["LeftUpperArm",0,-0.4,-0.8],["RightForearm",0,0.5,0],["Head",0,-0.3,0]]'
run(){ POSE="$3" node shots.js $PWD/$1.glb p_$1_$2.png per; }
run Nagahide 1 "$P1" & run Nagahide 2 "$P2" & run Nagahide 3 "$P3" & wait
run Katsuie 1 "$P1" & run Katsuie 2 "$P2" & run Katsuie 3 "$P3" & wait
convert \( p_Nagahide_1.png p_Katsuie_1.png +append \) \( p_Nagahide_2.png p_Katsuie_2.png +append \) \( p_Nagahide_3.png p_Katsuie_3.png +append \) -append -resize 2300x pose.png
