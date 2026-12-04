# 使い方: python3 tools/make_jump.py [出力JSON]   (既定: assets/animations/jump.json)
# ジャンプのモーション(キーフレーム5個)を、このアプリのアニメーションJSON形式で書き出す。
# ボーン名はアプリ共通の19本(Hips〜RightFoot)で、anime_boy・ドール・ボクサーのどれにも使える。
# 各ボーンのレスト回転は単位クォータニオン(回転なし)なので、角度はそのまま「レストからの回転(度)」。
# モデルは+Zを向き、左側が+X。X軸まわりの+回転: 脚・腕は後ろへ、上体は前へ倒れる。
# Z軸まわりの+回転: 左腕・左脚は外側(+X)へ開く(右は-)。modelPositionは[x, y(高さ), z(前後)]。
import json, math, os, sys
import numpy as np

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "animations", "jump.json")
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

# 脚の長さ(太もも約0.33・すね約0.43)から、しゃがんだときに足が地面に残るよう
# Hipsの高さ(y)と前後(z)を決めている
K = [
 # 1. 溜め: 膝を深く曲げてしゃがみ、上体を前に倒して腕を後ろへ引く
 (0,  {**both("UpperLeg", -45), **both("LowerLeg", 90), **both("Foot", -45),
       "Spine": (15, 0, 0), "Chest": (10, 0, 0), "Head": (-20, 0, 0),
       **both("UpperArm", 55, 0, 12), **both("Forearm", -20)},
      (0, -0.22, 0.07)),
 # 2. 踏み切り: 膝と足首を伸ばし切って爪先立ち、腕を前から上へ振り上げて体を伸ばす
 (8,  {**both("UpperLeg", 0), **both("LowerLeg", 4), **both("Foot", 45),
       "Spine": (-6, 0, 0), "Chest": (-6, 0, 0), "Head": (6, 0, 0),
       **both("UpperArm", -150, 0, 14), **both("Forearm", -10)},
      (0, 0.14, 0)),
 # 3. 最高点: 膝を軽く引き上げ、腕は頭の上でV字に開く
 (16, {**both("UpperLeg", -50), **both("LowerLeg", 85), **both("Foot", 25),
       "Spine": (6, 0, 0), "Chest": (2, 0, 0), "Head": (-4, 0, 0),
       **both("UpperArm", -125, 0, 35), **both("Forearm", -15)},
      (0, 0.5, 0)),
 # 4. 着地: 脚を前へ出して衝撃を受け止めるように深く曲げ、腕は前へ
 (24, {**both("UpperLeg", -55), **both("LowerLeg", 105), **both("Foot", -50),
       "Spine": (25, 0, 0), "Chest": (10, 0, 0), "Head": (-30, 0, 0),
       **both("UpperArm", -45, 0, 10), **both("Forearm", -30)},
      (0, -0.26, 0.06)),
 # 5. 立ち上がり: 元の直立(レストポーズ)に戻る
 (36, {}, (0, 0, 0)),
]
TOTAL = K[-1][0]

keyframes = []
for frame, over, pos in K:
    pose = {b: [0.0, 0.0, 0.0, 1.0] for b in BONES}
    for b, e in over.items():
        pose[b] = [round(float(v), 5) for v in euler(*e)]
    keyframes.append({"frame": frame, "time": round(frame / FPS, 5), "pose": pose, "modelPosition": list(pos)})
json.dump({"formatVersion": 1, "type": "humanoid-pose-animation", "name": "jump", "fps": FPS, "totalFrames": TOTAL,
           "durationSeconds": round(TOTAL / FPS, 5), "boneNames": BONES, "keyframes": keyframes},
          open(OUT, "w"), indent=1)
print("wrote", OUT, len(keyframes), "keyframes")
