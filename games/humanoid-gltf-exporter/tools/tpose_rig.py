#!/usr/bin/env python3
"""Tポーズの静的メッシュ(Tripo製など、骨格なし)を関節位置で切断し、
このアプリの19本のヒューマノイドボーンに1パーツ=1ボーン(100%ウェイト)で
結びつけるオフライン前処理(要 numpy)。アプリ本体には含まれない。

    # ボクサー(アプリ内蔵モデル): assets/boxer_parts.json / boxer_joints.json を作る
    # (2つ目の引数にパスを渡すと、同じ内容のボーン・スキン入りGLBも書き出す)
    python3 tools/tpose_rig.py boxer
    python3 tools/tpose_rig.py boxer assets/boxer_rigged.glb

    # box_usa: ボーン・スキン入りのGLBを書き出す(アプリの📥で読み込める)
    python3 tools/tpose_rig.py box_usa path/to/box_usa.glb assets/box_usa_rigged.glb
    python3 tools/tpose_rig.py china path/to/china_rig.glb assets/china_rigged.glb
    python3 tools/tpose_rig.py anime_boy path/to/anime_boy_3d_model.glb assets/anime_boy_rigged.glb
    python3 tools/tpose_rig.py anime_girl path/to/anime_girl_3d_model.glb assets/anime_girl_rigged.glb

以前の前処理は、三角形を3頂点の多数決でパーツへ丸ごと割り当てていたうえ、
切れ目の位置とボーンの回転中心(関節)が一致していなかったため、関節を曲げると
パーツの一部が関節から大きく離れた位置で振り回され、メッシュが千切れたトゲの
ように見えていた。ここでは
  1. メッシュの断面から実際の肩・肘・手首・股関節・膝・足首などの中心を測り、
     その位置をそのままボーンの回転中心にする
  2. 各パーツの境界を「その関節を通る平面」とし、平面をまたぐ三角形は平面で
     切断して両側へ分ける(多数決をやめる)
ことで、各パーツが必ず自分の関節のところで切れているようにしている。
切断位置(くびれの位置)はモデルごとに異なるため、PRESETS にモデルごとの
値を持たせている(ワイヤーフレームと断面の太さの変化を見て決めた)。
"""
import json, math, os, struct, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, "..")
HEIGHT = 1.738  # 頭頂のY(ボクサーと同じ身長にそろえ、アニメーションを流用しやすくする)

PRESETS = {
    # 切断位置はすべてTポーズ・身長HEIGHTに正規化した座標
    "boxer": dict(
        SHOULDER_X=0.22, ELBOW_X=0.44, WRIST_X=0.61,
        HIP_Y=0.84, KNEE_Y=0.45, ANKLE_Y=0.13,
        SPINE_Y=1.00, CHEST_Y=1.15, NECK_Y=1.33, HEAD_Y=1.38,
        NECK_HALF_W=0.10, ARM_MIN_Y=0.84, HIPS_Y=0.92,
    ),
    "box_usa": dict(
        SHOULDER_X=0.24, ELBOW_X=0.44, WRIST_X=0.665,
        HIP_Y=0.85, KNEE_Y=0.50, ANKLE_Y=0.14,
        SPINE_Y=1.05, CHEST_Y=1.20, NECK_Y=1.42, HEAD_Y=1.48,
        NECK_HALF_W=0.10, ARM_MIN_Y=1.10, HIPS_Y=0.95,
    ),
    # china: ユーザー提供の関節位置の図(頭・首・肩・肘・手首・胸・腰・股関節・膝・
    # 足首)を、メッシュの断面で確かめながら決めた。肩は腕の付け根(脇の位置)、
    # 腰(骨盤)=Hips、胸=Chest。図にない背骨(Spine)は帯のくびれに置いた
    "china": dict(
        SHOULDER_X=0.18, ELBOW_X=0.42, WRIST_X=0.57,
        HIP_Y=0.84, KNEE_Y=0.50, ANKLE_Y=0.15,
        SPINE_Y=1.08, CHEST_Y=1.20, NECK_Y=1.33, HEAD_Y=1.37,
        NECK_HALF_W=0.10, ARM_MIN_Y=1.10, HIPS_Y=0.94,
        HIP_X=0.125,
        # 腰から膝上まで垂れている前後・左右の布(前掛け)は、太ももと同じ
        # 高さにあるが脚ではないため、太ももの軸(股関節→膝)からこの距離より
        # 離れた三角形は太ももではなく腰(Hips)に付ける。左右の脚の境界(x=0)で
        # 前掛けが縦に裂けて片側だけ脚と一緒に動くのを防ぐため
        SKIRT_RADIUS=0.13,
        HEAD_ALL_X=True,
        JOINT_TEXTURE_UV=True,
    ),
    # anime_girl: Tripo製・テクスチャ付き(髪のトゲ・腰布・ブーツ付き)。関節位置は
    # ワイヤーフレームと断面の太さの変化から決めた。髪のトゲは肩幅より外まで出るので
    # HEAD_ALL_Xで頭に付ける。股関節は広いズボンで断面が測りにくいためHIP_Xを指定する
    "anime_girl": dict(
        SHOULDER_X=0.20, ELBOW_X=0.40, WRIST_X=0.60,
        HIP_Y=0.88, KNEE_Y=0.52, ANKLE_Y=0.20,
        SPINE_Y=1.08, CHEST_Y=1.22, NECK_Y=1.38, HEAD_Y=1.42,
        NECK_HALF_W=0.06, ARM_MIN_Y=1.20, HIPS_Y=1.00,
        HIP_X=0.125,
        HEAD_ALL_X=True,
        JOINT_TEXTURE_UV=True,
        # 親指はTポーズで手首(WRIST_X)より腕側から前(+Z)・下へ出ているので、
        # x>=0.535 かつ z>=0.005 かつ y<1.33 の範囲を前腕ではなく手に含める(握るときに親指も曲げられるように)
        THUMB_BOX=(0.535, 0.005, 1.33),
    ),
    # anime_boy: Tripo製・テクスチャなし(単色グレー)。1つのメッシュに3体入って
    # いるため、KEEPで一番大きい正面向きの1体(元の座標で x<0.15, z>0.1 の範囲)
    # だけを残す。関節カバー球・本体とも元のマテリアルと同じグレーで塗る
    "anime_boy": dict(
        KEEP=((-0.6, 0.15), (0.1, 0.35)),
        SHOULDER_X=0.19, ELBOW_X=0.38, WRIST_X=0.50,
        HIP_Y=0.95, KNEE_Y=0.62, ANKLE_Y=0.19,
        SPINE_Y=1.08, CHEST_Y=1.20, NECK_Y=1.38, HEAD_Y=1.44,
        NECK_HALF_W=0.08, ARM_MIN_Y=1.20, HIPS_Y=1.00,
        HEAD_ALL_X=True,
        COLOR=[204, 204, 204],
        # 手の形のシェイプキー(モーフターゲット)。値は左手(+X)・Tポーズ・正規化後の座標。
        # 手のひらは下向き(-Y)、指は+X方向、親指は+Z(前)側に出ている
        UPPER_ARM_EXTEND=0.50,  # 上腕(肩〜肘)を元の長さの+50%に伸ばす(ユーザーの要望)
        HAND_MORPH=dict(
            KNUCKLE_X=0.615,    # 指の付け根(ここから先の頂点を曲げる)
            FINGER_Y=1.336,     # 指の中心線の高さ(曲げの基準)
            FINGER_LEN=0.10,    # 指の長さ(付け根→指先)
            THUMB_BASE=(0.56, 1.30, 0.0),  # 親指の付け根(回転の中心)
            THUMB_Z=(0.004, 0.024),        # このzの範囲で親指の動きを0→100%に移す(手のひらとの境目をなめらかに)
            # 名前: (指全体の曲げ角度[度], 親指の内側への回転[度], 親指の下向きの回転[度])
            SHAPES={"HandGrip": (245, 80, 35), "HandRelax": (70, 22, 10)},
        ),
    ),
}
MARGIN = 0.02       # 子パーツを親側へはみ出させる重なり幅(曲げたときの隙間対策)
ARM_DOWN_DEG = 80   # Tポーズの腕を肩中心に下げる角度(90°だと胴体にめり込むため少し開く)
SKIN_COLOR = [217, 160, 102]  # 関節カバー球の色(初期のプリミティブ版と同じ肌色)
MORPH_NAMES = []   # rigが作ったシェイプキーの名前(write_glbがモーフターゲットとして書き出す)
BODY_COLOR = None             # テクスチャのないモデルの本体色(sRGB 0-255)。PRESETSのCOLORで設定


# ---------- glbの読み込み ----------
def load_glb(path, keep=None):
    f = open(path, "rb").read()
    jl = struct.unpack("<I", f[12:16])[0]
    j = json.loads(f[20:20 + jl])
    b = f[20 + jl + 8:]
    prim = j["meshes"][0]["primitives"][0]

    def acc(i, dt, n):
        a = j["accessors"][i]
        bv = j["bufferViews"][a["bufferView"]]
        o = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(b, dtype=dt, count=a["count"] * n, offset=o).reshape(-1, n).astype(float)

    P = acc(prim["attributes"]["POSITION"], np.float32, 3)
    N = acc(prim["attributes"]["NORMAL"], np.float32, 3)
    # UVのないモデル(テクスチャなしの単色)は全頂点UV=(0,0)として扱う
    U = acc(prim["attributes"]["TEXCOORD_0"], np.float32, 2) if "TEXCOORD_0" in prim["attributes"] else np.zeros((len(P), 2))
    ia = j["accessors"][prim["indices"]]
    I = acc(prim["indices"], np.uint32 if ia["componentType"] == 5125 else np.uint16, 1).astype(int).reshape(-1, 3)
    if keep:
        # 1つのメッシュに複数体のキャラクターが入っているモデルは、残す1体の
        # 範囲(元の座標でのx・zの範囲)に3頂点とも入る三角形だけを残す
        (x0, x1), (z0, z1) = keep
        inside = (P[:, 0] > x0) & (P[:, 0] < x1) & (P[:, 2] > z0) & (P[:, 2] < z1)
        I = I[inside[I].all(1)]
        used = np.unique(I)
        remap = -np.ones(len(P), int); remap[used] = np.arange(len(used))
        P, N, U, I = P[used], N[used], U[used], remap[I]
    img = None
    if j.get("images"):
        bv = j["bufferViews"][j["images"][0]["bufferView"]]
        img = (b[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]], j["images"][0].get("mimeType", "image/jpeg"))
    # バウンディングボックスで正規化(左右・前後の中心を原点、足裏をY=0、頭頂をHEIGHT)
    lo, hi = P.min(0), P.max(0)
    P = P - np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
    P *= HEIGHT / P[:, 1].max()
    return P, N, U, I, img


# ---------- 半空間による凸領域での切断 ----------
# 半空間は (法線n, d) で n·p >= d の側を残す
def clip(poly, n, d):
    out = []
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        da, db = np.dot(n, a[:3]) - d, np.dot(n, b[:3]) - d
        if da >= 0:
            out.append(a)
        if (da >= 0) != (db >= 0):
            out.append(a + (b - a) * (da / (da - db)))
    return out


X, Y = (1, 0, 0), (0, 1, 0)
nX, nY = (-1, 0, 0), (0, -1, 0)
Z, nZ = (0, 0, 1), (0, 0, -1)
def above(y, m=0): return (Y, y - m)
def below(y, m=0): return (nY, -(y + m))
def right_of(x, m=0): return (X, x - m)    # x >= x0
def left_of(x, m=0): return (nX, -(x + m))  # x <= x0

def rot_z(deg):
    r = math.radians(deg)
    return np.array([[math.cos(r), -math.sin(r), 0], [math.sin(r), math.cos(r), 0], [0, 0, 1]])

def mirror(p): return np.array([-p[0], p[1], p[2]])


# ---------- 手の形のシェイプキー ----------
# 指の付け根より先の頂点を、手のひら側(-Y)へ巻き込むように曲げる(ベンド変形)。
# 付け根からの距離sの点は、半径R=指の長さ/曲げ角度の円弧に沿って角度s/Rだけ回る。
# 中心線からの高さhはそのまま円弧の半径方向の厚みになるので、指の太さが保たれる。
# 親指は付け根を中心に、手のひらの下(握った指の前)へ折りたたむように回す
def hand_morph_positions(P, hm):
    out = {}
    ax = np.abs(P[:, 0])
    sgn = np.where(P[:, 0] >= 0, 1.0, -1.0)
    L = P.copy(); L[:, 0] = ax  # 右手は左手に鏡映して同じ計算をする
    tb = np.array(hm["THUMB_BASE"])
    z0, z1 = hm["THUMB_Z"]
    tw = np.clip((L[:, 2] - z0) / (z1 - z0), 0, 1) * (L[:, 0] > tb[0])  # 親指らしさ(0〜1)
    hand = L[:, 0] > tb[0] - 0.06
    for name, (bend_deg, thumb_in, thumb_down) in hm["SHAPES"].items():
        Q = L.copy()
        # 指
        th_tot = math.radians(bend_deg)
        R = hm["FINGER_LEN"] / th_tot
        s_ = np.clip(L[:, 0] - hm["KNUCKLE_X"], 0, None)
        h = L[:, 1] - hm["FINGER_Y"]
        th = s_ / R
        fx = hm["KNUCKLE_X"] + (R + h) * np.sin(th)
        fy = hm["FINGER_Y"] - R + (R + h) * np.cos(th)
        fm = (s_ > 0) & (tw < 1) & hand
        Q[fm, 0] = np.where(s_[fm] > 0, fx[fm], Q[fm, 0])
        Q[fm, 1] = np.where(s_[fm] > 0, fy[fm], Q[fm, 1])
        # 親指: Y軸まわりに内側(-Z)へ、続いて付け根を通るX軸まわりに下へ回す
        a, b_ = math.radians(thumb_in), math.radians(-thumb_down)
        Ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
        Rx = np.array([[1, 0, 0], [0, math.cos(b_), -math.sin(b_)], [0, math.sin(b_), math.cos(b_)]])
        T_ = (L - tb) @ Ry.T @ Rx.T + tb
        w = tw[:, None]
        Q = Q * (1 - w) + T_ * w
        Q[~hand] = L[~hand]
        Q[:, 0] *= sgn
        out[name] = Q
    return out


def rig(src, c):
    P, N, U, I, img = load_glb(src, c.get("KEEP"))
    V = np.hstack([P, N, U])  # 1頂点 = [x,y,z, nx,ny,nz, u,v]
    # シェイプキーのあるモデルは、各シェイプの頂点位置を列として後ろに足す
    # ([x,y,z, nx,ny,nz, u,v, x1,y1,z1, x2,y2,z2, ...])。三角形を関節の平面で切る
    # ときも同じ割合で補間されるので、切断後の頂点にも正しいシェイプが付く
    global MORPH_NAMES
    morph_names = MORPH_NAMES = []
    if "HAND_MORPH" in c:
        mp = hand_morph_positions(P, c["HAND_MORPH"])
        morph_names = MORPH_NAMES = list(mp.keys())
        V = np.hstack([V] + [mp[k] for k in morph_names])
    # ---------- 上腕を伸ばす(UPPER_ARM_EXTEND) ----------
    # Tポーズの腕はX方向に伸びているので、肩(SHOULDER_X)〜肘(ELBOW_X)の間の頂点を
    # X方向に引き伸ばし、肘より先(前腕・手)はその長さぶん外側へ平行移動する。
    # 頭(耳など、HEAD_Yより上)は対象外。シェイプキーの列にも同じ変換を掛ける。
    # 以降の切断位置(肘・手首)も伸ばしたぶんだけ外側へずらす
    ext = c.get("UPPER_ARM_EXTEND", 0)
    if ext:
        SX0, EX0 = c["SHOULDER_X"], c["ELBOW_X"]
        d = (EX0 - SX0) * ext
        def stretch_x(Pcols):
            ax = np.abs(Pcols[:, 0])
            arm = (ax > SX0) & (Pcols[:, 1] < c["HEAD_Y"])
            shift = d * np.clip((ax - SX0) / (EX0 - SX0), 0, 1)
            Pcols[arm, 0] += np.sign(Pcols[arm, 0]) * shift[arm]
        for o in [0] + [8 + 3 * k for k in range(len(morph_names))]:
            cols = V[:, o:o + 3]
            stretch_x(cols)
            V[:, o:o + 3] = cols
        P = V[:, :3].copy()
        c = dict(c, ELBOW_X=EX0 + d, WRIST_X=c["WRIST_X"] + d)
    TRIS = [V[t] for t in I]

    # ---------- 断面から関節の中心を測る ----------
    def section_center(axis, val, filt):
        pts = []
        for t in I:
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                da, db = P[a][axis] - val, P[b][axis] - val
                if da * db < 0:
                    p = P[a] + (P[b] - P[a]) * (da / (da - db))
                    if filt(p):
                        pts.append(p)
        pts = np.array(pts)
        return (pts.min(0) + pts.max(0)) / 2, (pts.max(0) - pts.min(0))

    def sym(axis, val, filt_l, filt_r):
        """左右の断面中心を平均して左右対称な関節位置(左側, +X)を返す"""
        (cl, el), (cr, er) = section_center(axis, val, filt_l), section_center(axis, val * (-1 if axis == 0 else 1), filt_r)
        return np.array([(cl[0] - cr[0]) / 2, (cl[1] + cr[1]) / 2, (cl[2] + cr[2]) / 2]), (el + er) / 2

    if c.get("HEAD_ALL_X"):  # 肩の高さまで垂れる髪を腕の断面に含めない
        up = lambda p: c["ARM_MIN_Y"] < p[1] < c["HEAD_Y"]
    else:
        up = lambda p: p[1] > 1.1
    L, R = (lambda p: p[0] > 0), (lambda p: p[0] < 0)
    shoulder, shoulder_e = sym(0, c["SHOULDER_X"], up, up)
    elbow, elbow_e = sym(0, c["ELBOW_X"], up, up)
    wrist, _ = sym(0, c["WRIST_X"], up, up)
    hip, _ = sym(1, c["HIP_Y"], L, R)
    if "HIP_X" in c:  # 前掛けなどで股関節の断面が測れないモデルは、図から読んだ値を使う
        hip = np.array([c["HIP_X"], c["HIP_Y"], 0.0])
    knee, knee_e = sym(1, c["KNEE_Y"], L, R)
    ankle, _ = sym(1, c["ANKLE_Y"], L, R)
    neck_c, _ = section_center(1, c["NECK_Y"], lambda p: abs(p[0]) < c["NECK_HALF_W"])

    # ---------- パーツ領域(凸領域の和集合)で切り出す ----------
    def extract(region):
        tris = []
        for convex in region:
            for t in TRIS:
                poly = list(t)
                for n, d in convex:
                    poly = clip(poly, np.array(n, float), d)
                    if len(poly) < 3:
                        break
                if len(poly) < 3:
                    continue
                for k in range(1, len(poly) - 1):
                    tri = np.array([poly[0], poly[k], poly[k + 1]])
                    if np.linalg.norm(np.cross(tri[1, :3] - tri[0, :3], tri[2, :3] - tri[0, :3])) > 1e-10:
                        tris.append(tri)
        return tris

    M = MARGIN
    SX, EX, WX = c["SHOULDER_X"], c["ELBOW_X"], c["WRIST_X"]
    HY, KY, AY = c["HIP_Y"], c["KNEE_Y"], c["ANKLE_Y"]
    SY, CY, NY, HDY, NW, AMY = c["SPINE_Y"], c["CHEST_Y"], c["NECK_Y"], c["HEAD_Y"], c["NECK_HALF_W"], c["ARM_MIN_Y"]
    arm_top = [below(HDY)] if c.get("HEAD_ALL_X") else []  # 頭の範囲(髪など)を腕に含めない
    regions = {
        "Hips": [[above(HY), below(SY), right_of(-SX), left_of(SX)]],
        "Spine": [[above(SY, M), below(CY), right_of(-SX), left_of(SX)]],
        "Chest": [[above(CY, M), below(NY), right_of(-SX), left_of(SX)],
                  [above(NY), below(HDY), right_of(NW), left_of(SX)],
                  [above(NY), below(HDY), right_of(-SX), left_of(-NW)]],
        "Neck": [[above(NY, M), below(HDY), right_of(-NW), left_of(NW)]],
        # HEAD_ALL_X: 頭をX方向に制限しない(肩幅より外まで垂れる髪・リボンも頭に付ける)
        "Head": [[above(HDY, M)] + ([] if c.get("HEAD_ALL_X") else [right_of(-SX), left_of(SX)])],
        "LeftUpperArm": [[above(AMY), *arm_top, right_of(SX, M), left_of(EX)]],
        "LeftForearm": [[above(AMY), *arm_top, right_of(EX, M), left_of(WX)]],
        "LeftHand": [[above(AMY), *arm_top, right_of(WX, M)]],
        "RightUpperArm": [[above(AMY), *arm_top, left_of(-SX, M), right_of(-EX)]],
        "RightForearm": [[above(AMY), *arm_top, left_of(-EX, M), right_of(-WX)]],
        "RightHand": [[above(AMY), *arm_top, left_of(-WX, M)]],
        "LeftUpperLeg": [[below(HY, M), above(KY), right_of(0)]],
        "LeftLowerLeg": [[below(KY, M), above(AY), right_of(0)]],
        "LeftFoot": [[below(AY, M), right_of(0)]],
        "RightUpperLeg": [[below(HY, M), above(KY), left_of(0)]],
        "RightLowerLeg": [[below(KY, M), above(AY), left_of(0)]],
        "RightFoot": [[below(AY, M), left_of(0)]],
    }
    if "THUMB_BOX" in c:
        # 手首より腕側にある親指の範囲を前腕から外して手へ移す(凸領域の和で前腕を作り直す)
        TX, TZ, TY = c["THUMB_BOX"]
        for side, sg in (("Left", 1), ("Right", -1)):
            fore_x = [right_of(EX, M), left_of(WX)] if sg > 0 else [left_of(-EX, M), right_of(-WX)]
            base = [above(AMY), *arm_top] + fore_x
            in_x = right_of(TX) if sg > 0 else left_of(-TX)
            out_x = left_of(TX) if sg > 0 else right_of(-TX)
            regions[side + "Forearm"] = [
                base + [(nZ, -TZ)],                      # z <= TZ
                base + [(Z, TZ), out_x],                 # z >= TZ, 親指より腕側
                base + [(Z, TZ), in_x, above(TY)],       # z >= TZ, 親指の上
            ]
            regions[side + "Hand"] = regions[side + "Hand"] + [base + [(Z, TZ), in_x, below(TY)]]
    parts = {name: extract(r) for name, r in regions.items()}

    # ---------- 前掛け(太ももと同じ高さの布)を腰へ移す ----------
    if "SKIRT_RADIUS" in c:
        for side, sgn in (("Left", 1), ("Right", -1)):
            a = np.array([sgn * hip[0], hip[1], hip[2]])
            b = np.array([sgn * knee[0], knee[1], knee[2]])
            keep = []
            for tri in parts[side + "UpperLeg"]:
                p = tri[:, :3].mean(0)
                t = np.clip(np.dot(p - a, b - a) / np.dot(b - a, b - a), 0, 1)
                (keep if np.linalg.norm(p - (a + t * (b - a))) <= c["SKIRT_RADIUS"] else parts["Hips"]).append(tri)
            parts[side + "UpperLeg"] = keep

    # ---------- 腕をTポーズから体側へ下げる(肩中心の剛体回転) ----------
    R_L, R_R = rot_z(-ARM_DOWN_DEG), rot_z(ARM_DOWN_DEG)
    S_L, S_R = shoulder, mirror(shoulder)
    for side, Rm, S in (("Left", R_L, S_L), ("Right", R_R, S_R)):
        for seg in ("UpperArm", "Forearm", "Hand"):
            for tri in parts[side + seg]:
                tri[:, :3] = (tri[:, :3] - S) @ Rm.T + S
                tri[:, 3:6] = tri[:, 3:6] @ Rm.T
                for k in range(len(morph_names)):
                    o = 8 + 3 * k
                    tri[:, o:o + 3] = (tri[:, o:o + 3] - S) @ Rm.T + S
    elbow_rest = (elbow - shoulder) @ R_L.T + shoulder
    wrist_rest = (wrist - shoulder) @ R_L.T + shoulder

    # ---------- ボーン(すべて回転なし、ワールド位置で定義) ----------
    def lr(name, p):
        return [("Left" + name, np.asarray(p, float)), ("Right" + name, mirror(np.asarray(p, float)))]
    bone_world = dict([
        ("Hips", np.array([0, c["HIPS_Y"], 0.0])),
        ("Spine", np.array([0, SY, 0.0])),
        ("Chest", np.array([0, CY, 0.0])),
        ("Neck", np.array([0, NY, round(float(neck_c[2]), 2)])),
        ("Head", np.array([0, HDY, 0.0])),
        *lr("Shoulder", [round(SX * 0.4, 3), shoulder[1], shoulder[2]]),
        *lr("UpperArm", shoulder), *lr("Forearm", elbow_rest), *lr("Hand", wrist_rest),
        *lr("UpperLeg", hip), *lr("LowerLeg", knee), *lr("Foot", ankle),
    ])
    joints = {
        "LeftShoulder": {"bone": "LeftUpperArm", "radius": round(float(shoulder_e[1]) / 2 * 0.85, 3), "center": S_L},
        "RightShoulder": {"bone": "RightUpperArm", "radius": round(float(shoulder_e[1]) / 2 * 0.85, 3), "center": S_R},
        "LeftElbow": {"bone": "LeftForearm", "radius": round(float(elbow_e[1]) / 2 * 0.85, 3), "center": elbow_rest},
        "RightElbow": {"bone": "RightForearm", "radius": round(float(elbow_e[1]) / 2 * 0.85, 3), "center": mirror(elbow_rest)},
        "LeftHip": {"bone": "LeftUpperLeg", "radius": 0.07, "center": hip},
        "RightHip": {"bone": "RightUpperLeg", "radius": 0.07, "center": mirror(hip)},
        "LeftKnee": {"bone": "LeftLowerLeg", "radius": round(float(knee_e[0]) / 2 * 0.85, 3), "center": knee},
        "RightKnee": {"bone": "RightLowerLeg", "radius": round(float(knee_e[0]) / 2 * 0.85, 3), "center": mirror(knee)},
    }
    if c.get("JOINT_TEXTURE_UV"):
        # 関節カバー球を肌色の単色ではなく、その関節の周りの服・肌と同じ色に
        # するため、関節に最も近い元の頂点のUVを球全体に割り当てる(本体と
        # 同じテクスチャの1点の色で塗られる)。服を着た関節で肌色の球が
        # 見えてしまうのを防ぐ
        # Pは腕を下ろす前(Tポーズ)の座標なので、腕の関節はTポーズでの位置で探す
        tpose = {"LeftShoulder": S_L, "RightShoulder": S_R, "LeftElbow": elbow, "RightElbow": mirror(elbow)}
        for jname, jv in joints.items():
            d = np.linalg.norm(P - tpose.get(jname, jv["center"]), axis=1)
            jv["uv"] = U[int(np.argmin(d))].tolist()
    return parts, joints, bone_world, img


PARENT = {
    "Hips": None, "Spine": "Hips", "Chest": "Spine", "Neck": "Chest", "Head": "Neck",
    "LeftShoulder": "Chest", "LeftUpperArm": "LeftShoulder", "LeftForearm": "LeftUpperArm", "LeftHand": "LeftForearm",
    "RightShoulder": "Chest", "RightUpperArm": "RightShoulder", "RightForearm": "RightUpperArm", "RightHand": "RightForearm",
    "LeftUpperLeg": "Hips", "LeftLowerLeg": "LeftUpperLeg", "LeftFoot": "LeftLowerLeg",
    "RightUpperLeg": "Hips", "RightLowerLeg": "RightUpperLeg", "RightFoot": "RightLowerLeg",
}


def part_arrays(tris):
    arr = np.array(tris).reshape(-1, tris[0].shape[1]) if tris else np.zeros((0, 8 + 3 * len(MORPH_NAMES)))
    arr[:, 3:6] /= np.maximum(np.linalg.norm(arr[:, 3:6], axis=1, keepdims=True), 1e-9)
    return arr


# ---------- 出力1: アプリ内蔵ボクサー用のJSON ----------
def write_app_json(parts, joints, bone_world):
    def r5(a): return [round(float(x), 5) for x in a]
    def c3(p): return [round(float(x), 4) for x in p]
    out = {}
    for name, tris in parts.items():
        arr = part_arrays(tris)
        out[name] = {"positions": r5(arr[:, :3].ravel()), "normals": r5(arr[:, 3:6].ravel()), "uvs": r5(arr[:, 6:8].ravel())}
        print(f"{name:14s} {len(tris):4d} tris")
    json.dump(out, open(os.path.join(APP, "assets", "boxer_parts.json"), "w"), separators=(",", ":"))
    js = {k: {"bone": v["bone"], "radius": v["radius"], "center": c3(v["center"])} for k, v in joints.items()}
    json.dump({"joints": js, "skinColor": SKIN_COLOR}, open(os.path.join(APP, "assets", "boxer_joints.json"), "w"), separators=(",", ":"))
    # main.js の buildBoxerBoneHierarchy に書き写すボーンのワールド位置
    print("\n# bone world positions")
    for k, v in bone_world.items():
        print(f"{k:14s} {c3(v)}")


# ---------- 出力2: ボーン・スキン入りGLB ----------
def sphere(center, radius, w=14, h=12):
    pos, nrm, idx = [], [], []
    for iy in range(h + 1):
        v = iy / h
        for ix in range(w + 1):
            u = ix / w
            n = np.array([-math.cos(u * 2 * math.pi) * math.sin(v * math.pi), math.cos(v * math.pi), math.sin(u * 2 * math.pi) * math.sin(v * math.pi)])
            pos.append(center + n * radius)
            nrm.append(n)
    for iy in range(h):
        for ix in range(w):
            a, b = iy * (w + 1) + ix + 1, iy * (w + 1) + ix
            c_, d = (iy + 1) * (w + 1) + ix, (iy + 1) * (w + 1) + ix + 1
            if iy != 0:
                idx.append((a, b, d))
            if iy != h - 1:
                idx.append((b, c_, d))
    return np.array(pos), np.array(nrm), np.array(idx)


def write_glb(parts, joints, bone_world, img, out_path, name):
    bones = list(PARENT.keys())
    bidx = {b: i for i, b in enumerate(bones)}
    # 身体パーツ: パーツごとに頂点を重複除去してインデックス化
    pos, nrm, uv, jnt, idx = [], [], [], [], []
    mpos = [[] for _ in MORPH_NAMES]
    for pname, tris in parts.items():
        arr = part_arrays(tris)
        key = {}
        for row in np.round(arr, 6):
            k = tuple(row)
            if k not in key:
                key[k] = len(pos)
                pos.append(row[:3]); nrm.append(row[3:6]); uv.append(row[6:8]); jnt.append(bidx[pname])
                for mk in range(len(MORPH_NAMES)):
                    mpos[mk].append(row[8 + 3 * mk:11 + 3 * mk])
            idx.append(key[k])
    # 関節カバー球(テクスチャなしの肌色マテリアル、別プリミティブ)
    # (JOINT_TEXTURE_UVのモデルは、本体と同じテクスチャの1点の色で塗る)
    spos, snrm, sjnt, sidx, suv = [], [], [], [], []
    for jv in joints.values():
        p, n_, t = sphere(np.asarray(jv["center"], float), jv["radius"])
        sidx.extend((t + len(spos)).ravel().tolist())
        spos.extend(p); snrm.extend(n_); sjnt.extend([bidx[jv["bone"]]] * len(p))
        suv.extend([jv.get("uv", [0, 0])] * len(p))
    sphere_uv = all("uv" in jv for jv in joints.values())

    bin_ = bytearray()
    views, accs = [], []
    def add(data, comp, typ, target=None, minmax=False):
        while len(bin_) % 4:
            bin_.append(0)
        raw = data.tobytes()
        v = {"buffer": 0, "byteOffset": len(bin_), "byteLength": len(raw)}
        if target:
            v["target"] = target
        views.append(v)
        bin_.extend(raw)
        count = data.shape[0]
        a = {"bufferView": len(views) - 1, "componentType": comp, "count": count, "type": typ}
        if minmax:
            a["min"] = data.min(0).tolist(); a["max"] = data.max(0).tolist()
        accs.append(a)
        return len(accs) - 1

    def smooth_normals(P_, I_):
        """同じ位置の頂点をまとめて、面積で重み付けした面法線の平均を頂点法線にする"""
        P_ = np.asarray(P_); T_ = np.asarray(I_).reshape(-1, 3)
        _, inv = np.unique(np.round(P_, 5), axis=0, return_inverse=True)
        inv = inv.ravel()
        fn = np.cross(P_[T_[:, 1]] - P_[T_[:, 0]], P_[T_[:, 2]] - P_[T_[:, 0]])
        acc_ = np.zeros((inv.max() + 1, 3))
        for k in range(3):
            np.add.at(acc_, inv[T_[:, k]], fn)
        n_ = acc_[inv]
        return n_ / np.maximum(np.linalg.norm(n_, axis=1, keepdims=True), 1e-12)

    def morph_targets(P_, I_, M_):
        """シェイプキー: 位置と法線の差分(動かない頂点の差分は0)"""
        if not MORPH_NAMES:
            return None
        P_ = np.asarray(P_, float)
        out_ = []
        nb = smooth_normals(P_, I_) if len(P_) else None
        for k in range(len(MORPH_NAMES)):
            Pm = np.asarray(M_[k], float) if M_ is not None else P_
            dP = Pm - P_
            moved = np.linalg.norm(dP, axis=1) > 1e-7
            dN = np.zeros_like(P_)
            if moved.any():
                dN[moved] = (smooth_normals(Pm, I_) - nb)[moved]
            out_.append({"POSITION": add(dP.astype(np.float32), 5126, "VEC3", 34962, True),
                         "NORMAL": add(dN.astype(np.float32), 5126, "VEC3", 34962)})
        return out_

    def prim(P_, N_, J_, I_, U_=None, material=0, M_=None):
        J4 = np.zeros((len(J_), 4), np.uint8); J4[:, 0] = J_
        W4 = np.zeros((len(J_), 4), np.float32); W4[:, 0] = 1
        attrs = {
            "POSITION": add(np.asarray(P_, np.float32), 5126, "VEC3", 34962, True),
            "NORMAL": add(np.asarray(N_, np.float32), 5126, "VEC3", 34962),
            "JOINTS_0": add(J4, 5121, "VEC4", 34962),
            "WEIGHTS_0": add(W4, 5126, "VEC4", 34962),
        }
        if U_ is not None:
            attrs["TEXCOORD_0"] = add(np.asarray(U_, np.float32), 5126, "VEC2", 34962)
        p_ = {"attributes": attrs, "indices": add(np.asarray(I_, np.uint32), 5125, "SCALAR", 34963), "material": material}
        t_ = morph_targets(P_, I_, M_)
        if t_:
            p_["targets"] = t_  # glTFでは同じメッシュの全プリミティブが同じ数のシェイプを持つ必要がある(関節球は差分0)
        return p_

    prims = [prim(pos, nrm, jnt, idx, uv, 0, mpos), prim(spos, snrm, sjnt, sidx, suv, 0) if sphere_uv else prim(spos, snrm, sjnt, sidx, None, 1)]
    # inverseBindMatrices: 全ボーンが回転なしなので「ワールド位置の逆平行移動」になる(列優先)
    ibm = np.zeros((len(bones), 16), np.float32)
    for i, b in enumerate(bones):
        m = np.eye(4); m[:3, 3] = -bone_world[b]
        ibm[i] = m.T.ravel()
    ibm_acc = add(ibm, 5126, "MAT4")
    img_view = None
    if img:
        while len(bin_) % 4:
            bin_.append(0)
        views.append({"buffer": 0, "byteOffset": len(bin_), "byteLength": len(img[0])})
        bin_.extend(img[0]); img_view = len(views) - 1
    while len(bin_) % 4:
        bin_.append(0)

    nodes = [{"name": name, "mesh": 0, "skin": 0}]
    for b in bones:
        p = PARENT[b]
        local = bone_world[b] - (bone_world[p] if p else 0)
        nodes.append({"name": b, "translation": [round(float(x), 5) for x in local]})
    for b in bones:
        kids = [1 + bidx[k] for k, p in PARENT.items() if p == b]
        if kids:
            nodes[1 + bidx[b]]["children"] = kids
    srgb_to_lin = lambda c_: ((c_ / 255 + 0.055) / 1.055) ** 2.4
    gltf = {
        "asset": {"version": "2.0", "generator": "humanoid-gltf-exporter tools/tpose_rig.py"},
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": [0, 1 + bidx["Hips"]]}],
        "nodes": nodes,
        "meshes": [{"name": name, "primitives": prims} | ({"weights": [0] * len(MORPH_NAMES), "extras": {"targetNames": MORPH_NAMES}} if MORPH_NAMES else {})],
        "skins": [{"name": "Armature", "joints": [1 + i for i in range(len(bones))], "skeleton": 1 + bidx["Hips"], "inverseBindMatrices": ibm_acc}],
        "materials": [
            {"name": "body", "pbrMetallicRoughness": ({"baseColorTexture": {"index": 0}} if img else {"baseColorFactor": [srgb_to_lin(x) for x in BODY_COLOR] + [1]} if BODY_COLOR else {}) | {"metallicFactor": 0, "roughnessFactor": 0.9 if img else 0.55}},
            {"name": "joint", "pbrMetallicRoughness": {"baseColorFactor": [srgb_to_lin(x) for x in SKIN_COLOR] + [1], "metallicFactor": 0, "roughnessFactor": 0.6}},
        ],
        "accessors": accs,
        "bufferViews": views,
        "buffers": [{"byteLength": len(bin_)}],
    }
    if img:
        gltf["images"] = [{"bufferView": img_view, "mimeType": img[1]}]
        gltf["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]
        gltf["textures"] = [{"sampler": 0, "source": 0}]
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(bin_), 0x004E4942)); f.write(bin_)
    for pname, tris in parts.items():
        print(f"{pname:14s} {len(tris):5d} tris")
    print(f"wrote {out_path} ({total} bytes, {len(pos)} verts, {len(idx)//3} tris, {len(bones)} bones)")


if __name__ == "__main__":
    model = sys.argv[1] if len(sys.argv) > 1 else "boxer"
    if model == "boxer":
        src = os.path.join(APP, "..", "third-person-boxer-3d", "assets", "boxer.glb")
        parts, joints, bone_world, img = rig(src, PRESETS["boxer"])
        write_app_json(parts, joints, bone_world)
        if len(sys.argv) > 2:  # 追加の引数があれば、同じ内容のボーン・スキン入りGLBも書き出す
            write_glb(parts, joints, bone_world, img, sys.argv[2], "boxer")
    else:
        src, out = sys.argv[2], sys.argv[3]
        if "COLOR" in PRESETS[model]:
            SKIN_COLOR = BODY_COLOR = PRESETS[model]["COLOR"]
        parts, joints, bone_world, img = rig(src, PRESETS[model])
        write_glb(parts, joints, bone_world, img, out, model)
