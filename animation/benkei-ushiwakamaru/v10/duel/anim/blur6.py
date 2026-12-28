# 薙刀が速く振られるコマは、ぶれを細かく重ねて縞を消す
import json,math
f='../page/camera.json';J=json.load(open(f));n=0
for c in J['cuts'].values():
    if not c.get('tip'): continue
    q=c['tipFps']
    for i,b in enumerate(c['blur']):
        if b<4: continue
        a=min(len(c['tip'])-1,round(i/30*q));z=max(0,a-q//30);d=math.dist(c['tip'][a][:3],c['tip'][z][:3])
        if d>.28 and any(s-.05<i/30<e+.05 for s,e in c['fx']['swing']): c['blur'][i]=min(28,max(b,round(d*16)));n+=1
json.dump(J,open(f,'w'),separators=(',',':'));print('細かくしたコマ',n,'描く枚数',sum(sum(c['blur']) for c in J['cuts'].values()))
