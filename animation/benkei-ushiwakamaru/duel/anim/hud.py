"""体力ゲージの画面。camera.json の dmg(当たった時刻)に合わせて減る。python3 hud.py → v/hud.mov(透過)"""
import json,subprocess,numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
C=json.load(open('../page/camera.json'))['cuts'];S=json.load(open('../page/stage.json'))['cuts'];t0={c['id']:c['t'][0] for c in S};D={'u':[],'b':[]}
for i,c in C.items():
    for t,w,k in c['fx'].get('dmg',[]): D[w].append((t0[i]+t,k))
for w in D: D[w].sort()
W,H=1920,190;Z=2;X0,X1,Y,BH=100,812,118,30
f=lambda s:ImageFont.truetype(__import__('os').environ.get('YUJI','YujiSyuku-Regular.ttf'),s*Z)
def life(w,t,lag=0):
    v=1
    for a,k in D[w]:
        n=max(0,v-k);u=np.clip((t-a-lag)/(.12 if not lag else .45),0,1);v=v+(n-v)*u if t>a+lag else v
        if u<1: break
    return round(float(v),3)
def base():
    i=Image.new('RGBA',(W*Z,H*Z));d=ImageDraw.Draw(i)
    for t,x,a in(('牛若丸',X0,'ls'),('弁慶',W-X0,'rs')): d.text((x*Z,(Y-18)*Z),t,font=f(50),fill='white',anchor=a,stroke_width=5*Z,stroke_fill=(10,14,34))
    d.rounded_rectangle([(960-88)*Z,34*Z,(960+88)*Z,150*Z],58*Z,fill=(9,14,32,235),outline=(120,136,170),width=4*Z);d.text((960*Z,92*Z),'99',font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',74*Z),fill='white',anchor='mm')
    return i
B=base()
def bar(i,l,lag,flip,col):
    n=X1-X0;m=Image.new('RGBA',(n*Z+40*Z,(BH+24)*Z));d=ImageDraw.Draw(m);o=12*Z;w=n*Z;h=BH*Z;P=lambda a,g=0:[(o+a-g,o-g),(o+w+g*.6,o-g),(o+w+14*Z+g,o+h/2),(o+w+g*.6,o+h+g),(o+a-g,o+h+g)]
    d.polygon(P(0,6*Z),fill=(9,12,28));d.polygon(P(0,4*Z),fill=(196,176,120));d.polygon(P(0,0),fill=(40,18,34))
    g=np.zeros((m.height,m.width,4),np.uint8);a0=o+w*(1-l);aL=o+w*(1-lag);xs=np.arange(m.width);L=max(1,w*l)
    if lag>0: g[:,xs>=aL]=(238,238,230,255)
    if l>0:
        g[:,xs>=a0]=(255,205,46,255);u=(xs-a0)/L
        for lo,hi,c in col: g[:,(u>=lo)&(u<hi)&(xs>=a0)]=(*c,255)
    sh=np.ones(m.height);yy=(np.arange(m.height)-o)/h;sh=np.where(yy<.38,1.12,np.where(yy>.75,.80,1.0));g[...,:3]=np.clip(g[...,:3]*sh[:,None,None],0,255)
    mk=Image.new('L',m.size);ImageDraw.Draw(mk).polygon(P(0,0),fill=255);m.paste(Image.fromarray(g),(0,0),Image.fromarray(np.minimum(np.array(mk),g[...,3])))
    if flip: m=m.transpose(Image.FLIP_LEFT_RIGHT);i.alpha_composite(m,((W-X0)*Z-(n*Z+28*Z),(Y-0)*Z-12*Z))
    else: i.alpha_composite(m,(X0*Z-12*Z,Y*Z-12*Z))
cache={}
def frame(t):
    k=(life('u',t),life('u',t,.5),life('b',t),life('b',t,.5))
    if k not in cache:
        i=B.copy();bar(i,k[0],k[1],False,[(0,.22,(126,200,232))]);bar(i,k[2],k[3],True,[(0,.25,(232,58,44)),(.25,.40,(250,150,44))]);i=i.resize((W,H),Image.LANCZOS);cache.clear();cache[k]=np.array(i)
    a=min(1,max(0,(t-.4)/.5))*min(1,max(0,(149.2-t)/.8))
    x=cache[k].copy();x[...,3]=x[...,3]*a;return x.tobytes()
if __name__=='__main__':
    print('残り',life('u',150),life('b',150),D)
    p=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',f'{W}x{H}','-r','30','-i','-','-c:v','qtrle','v/hud.mov'],stdin=subprocess.PIPE)
    for n in range(4500): p.stdin.write(frame(n/30))
    p.stdin.close();p.wait()
