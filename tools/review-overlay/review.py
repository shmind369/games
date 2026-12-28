#!/usr/bin/env python3
"""映像確認用オーバーレイ(どの作品にも使えます。必要なもの: ffmpeg / Python3 / Pillow)

  python3 review.py render cuts.json 完成映像.mp4 --out 出力フォルダ [--mode both|review|final] [--place band|corner]
  python3 review.py at     cuts.json CUT08 66        番号 → 映像全体のフレーム・時刻・編集データ
  python3 review.py at     cuts.json CUT12 30-45     範囲でも指定できる
  python3 review.py when   cuts.json 32.2            映像全体の秒 → カット番号とフレーム
  python3 review.py sheet  cuts.json 映像.mp4 CUT12 30-45 --out 見本.png   その範囲の静止画を並べる
  python3 review.py check  cuts.json 映像.mp4        カット表と映像の長さ・fpsが合うか調べる

フレーム番号は各カットの先頭が 0(cuts.json の first_frame)。総フレーム数 N のカットで映像に出るのは 0〜N-1 で、
N は次のカットの 0 と同じ瞬間。開始位置は並び順と長さから毎回計算するので、長さを変えても id は変わらない。
"""
import argparse, json, os, re, shutil, subprocess, sys
from fractions import Fraction

def die(m): sys.exit('エラー: ' + m)
class Cuts:
    def __init__(s, path):
        s.dir = os.path.dirname(os.path.abspath(path)); j = s.j = json.load(open(path, encoding='utf-8')); s.fps = Fraction(str(j['fps'])); s.first = j.get('first_frame', 0); s.cuts = j['cuts']; a = 0
        for c in s.cuts:
            if not isinstance(c['frames'], int) or c['frames'] < 1: die(f"CUT {c['id']} の frames が正しくありません")
            c['start'] = a; a += c['frames']
        s.total = a; ids = [c['id'] for c in s.cuts]; s.count = j.get('total_cuts', len(ids))
        if len(set(ids)) != len(ids): die('同じカット番号が2つあります')
    def find(s, name):
        k = re.sub(r'^(CUT|カット)[\s_-]*', '', name.strip(), flags=re.I).upper(); n = lambda x: x.lstrip('0') or '0'
        for c in s.cuts:
            if n(c['id'].upper()) == n(k): return c
        die(f'カット {name} はありません')
    def rng(s, c, t):
        m = re.fullmatch(r'(\d+)(?:\s*[-〜~]\s*(\d+))?', t.strip()) or die('フレームは 66 や 30-45 の形で指定してください'); a = int(m[1]); b = int(m[2] or a); lo, hi = s.first, s.first + c['frames']
        if not lo <= a <= b <= hi: die(f"CUT {c['id']} のフレームは {lo}〜{hi} です")
        return a, b
    def abs(s, c, f): return c['start'] + f - s.first
    def cut_of(s, n):
        for c in s.cuts:
            if c['start'] <= n < c['start'] + c['frames']: return c
        die('映像の長さの外です')
    def tc(s, n): ms = round(n * 1000 / s.fps); return f'{ms//3600000:02d}:{ms//60000%60:02d}:{ms//1000%60:02d}.{ms%1000:03d}'
    def fields(s, n):
        c = s.cut_of(n); fps = str(s.fps) if s.fps.denominator == 1 else f'{float(s.fps):.3f}'
        return [('CUT', f"{c['id']} / {c.get('of', s.count):02d}"), ('FRAME', f"{n-c['start']+s.first:03d} / {c['frames']:03d}"), ('TIME', s.tc(n)), ('FPS', fps)]

def probe(v):
    r = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=width,height,r_frame_rate,nb_read_packets', '-of', 'json', v], capture_output=True, text=True, check=True).stdout)['streams'][0]
    return r['width'], r['height'], Fraction(r['r_frame_rate']), int(r['nb_read_packets'])
def check(C, v):
    w, h, fps, n = probe(v)
    if fps != C.fps: die(f'fpsが違います(映像 {fps} / カット表 {C.fps})')
    if n != C.total: die(f'フレーム数が違います(映像 {n} / カット表の合計 {C.total})')
    return w, h

class Painter:
    """1コマ分の表示を描く。数字の幅は固定なので、進んでも文字が揺れない"""
    def __init__(s, C, w, h, place):
        from PIL import Image, ImageDraw, ImageFont
        s.C, s.place, s.I, s.D = C, place, Image, ImageDraw; s.rows = 2 if place == 'band' and w < h * 1.2 else 1; u = min(w * (1.75 if s.rows == 2 else 1), h * 16 / 9) / 1920; font = lambda z: s.load(ImageFont, C.j.get('font'), max(9, round(z * u)))
        s.u = u; s.big, s.small = font(44 if place == 'band' else 30), font(26 if place == 'band' else 20); s.memo = {}
        s.size = (w, 2 * round(38 * u * (1.7 if s.rows == 2 else 1))) if place == 'band' else (2 * round(190 * u), 2 * round(82 * u))
        s.w = [max(s.big.getlength(v) for v in L) for L in zip(*[[x[1] for x in C.fields(c['start'] + c['frames'] - 1)] for c in C.cuts])]
        gaps = [s.small.getlength(k) + 14 * u for k in ('CUT', 'FRAME', 'TIME', 'FPS')]; need = [g + x for g, x in zip(gaps, s.w)]; s.gap = gaps; col = 4 // s.rows; s.cw = [max(need[c::col]) for c in range(col)]; s.sp = (w - sum(s.cw)) / col
        if place == 'band' and s.sp < 6 * u: die('画面の幅が足りません。--place corner を使ってください')
    @staticmethod
    def load(F, p, z):
        for q in filter(None, [p, 'JetBrainsMono-Bold.ttf', '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf', 'DejaVuSansMono-Bold.ttf', 'DejaVuSansMono.ttf', 'Menlo.ttc', 'consolab.ttf']):
            try: return F.truetype(q, z)
            except OSError: pass
        die('等幅フォントが見つかりません。cuts.json の "font" にフォントファイルを指定してください')
    def frame(s, n):
        F = s.C.fields(n); W, H = s.size; band = s.place == 'band'; i = s.I.new('RGBA', s.size, (10, 12, 18, 255 if band else 165)); d = s.D.Draw(i); key, val = (150, 165, 190, 255), (255, 255, 255, 255)
        if band:
            for n_, ((k, v), g) in enumerate(zip(F, s.gap)): c = n_ % len(s.cw); x = s.sp / 2 + sum(s.cw[:c]) + s.sp * c; y = H * (n_ // len(s.cw) + .5) / s.rows; d.text((x, y), k, font=s.small, fill=key, anchor='lm'); d.text((x + g, y), v, font=s.big, fill=(255, 214, 70, 255) if k in ('CUT', 'FRAME') else val, anchor='lm')
        else:
            for r, (k, v) in enumerate(F): y = H * (r + .5) / 4; d.text((14 * s.u, y), k, font=s.small, fill=key, anchor='lm'); d.text((100 * s.u, y), v, font=s.big, fill=(255, 214, 70, 255) if r < 2 else val, anchor='lm')
        return i

def render(C, a):
    w, h = check(C, a.video); os.makedirs(a.out, exist_ok=True); stem = a.name or os.path.splitext(os.path.basename(a.video))[0]; p = lambda m: os.path.join(a.out, f'{stem}_{m}.mp4')
    for m in ('REVIEW', 'FINAL'):
        if os.path.exists(p(m)) and not a.overwrite and a.mode in ('both', m.lower()): die(f'{p(m)} がすでにあります(上書きは --overwrite)')
    if a.mode in ('both', 'final'): shutil.copyfile(a.video, p('FINAL')); print('FINAL ', p('FINAL'), '(完成映像そのまま)')
    if a.mode == 'final': return
    P = Painter(C, w, h, a.place); W, H = P.size; fc = '[1:v]format=yuv420p[o];[0:v]format=yuv420p[v];[v][o]vstack=shortest=1[x]' if a.place == 'band' else f'[0:v][1:v]overlay={round(20*P.u)}:H-h-{round(20*P.u)}:shortest=1,format=yuv420p[x]'
    q = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-i', a.video, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{W}x{H}', '-r', str(C.fps), '-i', '-', '-filter_complex', fc, '-map', '[x]', '-map', '0:a?', '-c:a', 'copy', '-c:v', 'libx264', '-preset', a.preset, '-crf', str(a.crf), '-g', str(max(1, round(C.fps / 2))), '-r', str(C.fps), '-movflags', '+faststart', p('REVIEW')], stdin=subprocess.PIPE)
    for n in range(C.total): q.stdin.write(P.frame(n).tobytes())
    q.stdin.close()
    if q.wait(): die('ffmpeg が失敗しました')
    if probe(p('REVIEW'))[3] != C.total: die('出力のフレーム数が合いません')
    print('REVIEW', p('REVIEW'))

def at(C, a):
    c = C.find(a.cut); x, y = C.rng(c, a.frames)
    print(f"CUT {c['id']} / {C.count:02d}  {c.get('name', '')}")
    for f in dict.fromkeys((x, y)):
        n = C.abs(c, f); print(f"  FRAME {f:03d} / {c['frames']:03d}  カット内 {float(f-C.first)/float(C.fps):.3f}秒  全体 {C.tc(n)}  全体フレーム {n}" + ('  ※カットの終わり=次のカットの先頭' if f - C.first == c['frames'] else ''))
    for e in [c['edit']] if isinstance(c.get('edit'), str) else c.get('edit', []):
        q = os.path.join(C.dir, e); print('  編集データ', e, '' if os.path.exists(q) else '(ファイルなし)')
        if q.endswith('.json') and os.path.exists(q):
            for i, s in enumerate(json.load(open(q, encoding='utf-8')).get('persons', [])):
                K = [k['frame'] for k in s['keyframes']]; print(f"    {s['model'].get('name', i+1)}: 範囲内のキー {[k for k in K if x <= k <= y] or 'なし'} / 前後のキー {max([k for k in K if k < x], default='-')}, {min([k for k in K if k > y], default='-')}")

def sheet(C, a):
    from PIL import Image
    check(C, a.video); c = C.find(a.cut); x, y = C.rng(c, a.frames); y = min(y, C.first + c['frames'] - 1); x = min(x, y); st = max(1, -(-(y - x + 1) // a.max)); F = list(range(x, y + 1, st)); n0 = C.abs(c, x); w, h = probe(a.video)[:2]; W = a.width; col = min(4, len(F))
    r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{max(0, float((n0 - .5) / C.fps)):.6f}', '-i', a.video, '-vf', f"select='not(mod(n,{st}))',scale={W}:-2", '-fps_mode', 'vfr', '-frames:v', str(len(F)), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout; hh = len(r) // (len(F) * W * 3)
    P = Painter(C, W, W * 9 // 16, 'band'); B = P.size[1]; o = Image.new('RGB', (col * W, -(-len(F) // col) * (hh + B)))
    for i, f in enumerate(F): X, Y = i % col * W, i // col * (hh + B); o.paste(Image.frombytes('RGB', (W, hh), r[i*W*hh*3:(i+1)*W*hh*3]), (X, Y)); o.paste(P.frame(C.abs(c, f)).convert('RGB'), (X, Y + hh))
    o.save(a.out); print(a.out, F)

def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); s = p.add_subparsers(dest='cmd', required=True); q = {}
    for k in ('render', 'at', 'when', 'sheet', 'check'): q[k] = s.add_parser(k); q[k].add_argument('cuts')
    for k in ('render', 'sheet', 'check'): q[k].add_argument('video')
    for k in ('at', 'sheet'): q[k].add_argument('cut'); q[k].add_argument('frames')
    q['when'].add_argument('sec', type=float); r = q['render']; r.add_argument('--out', default='.'); r.add_argument('--name'); r.add_argument('--mode', choices=['both', 'review', 'final'], default='both'); r.add_argument('--place', choices=['band', 'corner'], default='band'); r.add_argument('--crf', type=int, default=20); r.add_argument('--preset', default='fast'); r.add_argument('--overwrite', action='store_true')
    r = q['sheet']; r.add_argument('--out', default='sheet.png'); r.add_argument('--max', type=int, default=12); r.add_argument('--width', type=int, default=640); a = p.parse_args(); C = Cuts(a.cuts)
    if a.cmd == 'when': n = int(Fraction(str(a.sec)) * C.fps + Fraction(1, 1000)); print('  '.join(f'{k} {v}' for k, v in C.fields(n)))
    elif a.cmd == 'check': check(C, a.video); print(f'OK {len(C.cuts)}カット {C.total}フレーム')
    else: {'render': render, 'at': at, 'sheet': sheet}[a.cmd](C, a)
if __name__ == '__main__': main()
