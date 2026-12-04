# 使い方: python3 tools/make_left_jab.py [出力JSON]   (既定: assets/animations/leftJab.json)
# 左ジャブ(キーフレーム5個)を、このアプリのアニメーションJSON形式で書き出す。
# 両手を握った構え(手の形のシェイプキーHandGripを1.0。シェイプキーのないモデルでは無視される)
# から、左拳をまっすぐ突き出して元の構えに戻る。
# ボーン名はアプリ共通の19本(Hips〜RightFoot)で、anime_boy・ドール・ボクサーのどれにも使える。
# 各ボーンのレスト回転は単位クォータニオン(回転なし)なので、角度はそのまま「レストからの回転(度)」。
# モデルは+Zを向き、左側が+X。X軸まわりの+回転: 脚・腕は後ろへ、上体は前へ倒れる。
# Z軸まわりの+回転: 左腕・左脚は外側(+X)へ開く(右は-)。modelPositionは[x, y(高さ), z(前後)]。
import json, math, os, sys
import numpy as np

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "animations", "leftJab.json")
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


# 構え(オーソドックス): 左足を前・右足を後ろに開き、両拳をあごの前に置く。上体はやや右向き
def guard(extra=None):
    p = {
     "LeftUpperLeg": (-20, 0, 6), "LeftLowerLeg": (20, 0, 0), "LeftFoot": (0, 0, 0),
     "RightUpperLeg": (12, 0, -6), "RightLowerLeg": (12, 0, 0), "RightFoot": (-24, 0, 0),
     "Hips": (0, -10, 0), "Spine": (6, -4, 0), "Chest": (4, -4, 0), "Head": (-8, 12, 0),
     "LeftUpperArm": (-30, 0, 12), "LeftForearm": (-125, 0, 0),
     "RightUpperArm": (-30, 0, -12), "RightForearm": (-125, 0, 0),
    }
    p.update(extra or {})
    return p

K = [
 # 1. 構え
 (0,  guard(), (0, -0.03, 0.06)),
 # 2. 打ち出し: 肩が前に出始め、左腕が半分伸びる
 (4,  guard({"Hips": (0, -13, 0), "Chest": (4, -9, 0), "Head": (-8, 20, 0),
             "LeftUpperArm": (-70, 0, 16), "LeftForearm": (-55, 0, 0), "LeftHand": (0, 0, 0),
             "LeftUpperLeg": (-23, 0, 6), "LeftLowerLeg": (23, 0, 0)}), (0, -0.03, 0.09)),
 # 3. インパクト: 左腕を肩の高さでまっすぐ伸ばし、体をひねって踏み込む(右手はあごを守る)
 #    体が右へひねるぶん腕が胸の前へ流れないよう、上腕のZ回転で左へ振って正面へ向ける
 (7,  guard({"Hips": (0, -17, 0), "Spine": (6, -6, 0), "Chest": (4, -14, 0), "Head": (-8, 30, 0),
             "LeftUpperArm": (-92, 0, 30), "LeftForearm": (-4, 0, 0), "LeftHand": (0, 0, 0),
             "RightUpperArm": (-34, 0, -10), "RightForearm": (-130, 0, 0),
             "LeftUpperLeg": (-26, 0, 6), "LeftLowerLeg": (26, 0, 0), "RightUpperLeg": (14, 0, -6)}), (0, -0.05, 0.12)),
 # 4. 引き戻し: 肘を折りたたみながら戻る
 (13, guard({"Hips": (0, -13, 0), "Chest": (4, -9, 0), "Head": (-8, 16, 0),
             "LeftUpperArm": (-62, 0, 14), "LeftForearm": (-85, 0, 0)}), (0, -0.03, 0.08)),
 # 5. 構えに戻る
 (20, guard(), (0, -0.03, 0.06)),
]
TOTAL = K[-1][0]

keyframes = []
for frame, over, pos in K:
    pose = {b: [0.0, 0.0, 0.0, 1.0] for b in BONES}
    for b, e in over.items():
        pose[b] = [round(float(v), 5) for v in euler(*e)]
    keyframes.append({"frame": frame, "time": round(frame / FPS, 5), "pose": pose, "modelPosition": list(pos),
                      "morph": {"HandGrip": 1.0, "HandRelax": 0.0}})
json.dump({"formatVersion": 1, "type": "humanoid-pose-animation", "name": "leftJab", "fps": FPS, "totalFrames": TOTAL,
           "durationSeconds": round(TOTAL / FPS, 5), "boneNames": BONES, "keyframes": keyframes},
          open(OUT, "w"), indent=1)
print("wrote", OUT, len(keyframes), "keyframes")
