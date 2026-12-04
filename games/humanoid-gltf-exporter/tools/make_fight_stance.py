# 使い方: python3 tools/make_fight_stance.py [出力JSON]   (既定: assets/animations/fightStance.json)
# 格闘ゲームの構え(足を大きく開いて腰を落とし、両拳を顔と胸の前に置く)を、キーフレーム1個の
# アニメーションJSON(このアプリの形式)として書き出す。両手は握りこぶし(手の形のHandGrip=1)。
# モデルは+Zを向き、左側が+X。YAWの符号: 負で右向き(=左肩が前に出る)
# ボーン名はアプリ共通の19本(Hips〜RightFoot)で、anime_boy・ドール・ボクサーのどれにも使える。
# 各ボーンのレスト回転は単位クォータニオン(回転なし)なので、角度はそのまま「レストからの回転(度)」。
# モデルは+Zを向き、左側が+X。X軸まわりの+回転: 脚・腕は後ろへ、上体は前へ倒れる。
# Z軸まわりの+回転: 左腕・左脚は外側(+X)へ開く(右は-)。modelPositionは[x, y(高さ), z(前後)]。
import json, math, os, sys
import numpy as np

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "animations", "fightStance.json")
BONES = ["Hips", "Spine", "Chest", "Neck", "Head", "LeftShoulder", "LeftUpperArm", "LeftForearm", "LeftHand",
         "RightShoulder", "RightUpperArm", "RightForearm", "RightHand", "LeftUpperLeg", "LeftLowerLeg", "LeftFoot",
         "RightUpperLeg", "RightLowerLeg", "RightFoot"]
FPS = 30

def qmul(a, b):
    x1, y1, z1, w1 = a; x2, y2, z2, w2 = b
    return np.array([w1*x2 + x1*w2 + y1*z2 - z1*y2, w1*y2 - x1*z2 + y1*w2 + z1*x2,
                     w1*z2 + x1*y2 - y1*x2 + z1*w2, w1*w2 - x1*x2 - y1*y2 - z1*z2])
def axq(ax, deg):
    h = math.radians(deg) / 2; v = np.zeros(3); v["xyz".index(ax)] = math.sin(h)
    return np.array([*v, math.cos(h)])
def euler(x, y, z):  # three.js 'XYZ'
    return qmul(qmul(axq("x", x), axq("y", y)), axq("z", z))

def both(name, x, y=0, z=0):
    """左右対称のポーズ(Y・Zの符号は右側で反転)"""
    return {"Left" + name: (x, y, z), "Right" + name: (x, -y, -z)}



# Y(高さ)は、足が地面に乗るようにanime_boyで測った値(腰を落とした分だけ下げる)
POS = (0, -0.081, 0.02)
POSE = {
 # 足: 左足を前、右足を後ろに大きく開き、膝を曲げて腰を落とす
 "LeftUpperLeg": (-22, 0, 16), "LeftLowerLeg": (40, 0, 0), "LeftFoot": (-18, 0, -6),
 "RightUpperLeg": (14, 0, -20), "RightLowerLeg": (36, 0, 0), "RightFoot": (-50, 0, 8),
 # 体: 少し右へひねって上体をやや前に倒し、視線は正面
 "Hips": (0, -22, 0), "Spine": (5, -8, 0), "Chest": (3, -8, 0), "Head": (-12, 26, 0),
 # 腕: 左(前)の拳は顔の高さ、右(後ろ)の拳は胸の前。肘を外へ張って構える
 "LeftUpperArm": (-48, 0, 28), "LeftForearm": (-118, 0, 0),
 "RightUpperArm": (-22, 0, -24), "RightForearm": (-108, 0, 0),
}
pose = {b: [0.0, 0.0, 0.0, 1.0] for b in BONES}
for b, e in POSE.items():
    pose[b] = [round(float(v), 5) for v in euler(*e)]
kf = {"frame": 0, "time": 0.0, "pose": pose, "modelPosition": list(POS), "morph": {"HandGrip": 1.0, "HandRelax": 0.0}}
json.dump({"formatVersion": 1, "type": "humanoid-pose-animation", "name": "fightStance", "fps": FPS, "totalFrames": 30,
           "durationSeconds": 1.0, "boneNames": BONES, "keyframes": [kf]}, open(OUT, "w"), indent=1)
print("wrote", OUT, "(1 keyframe)")
