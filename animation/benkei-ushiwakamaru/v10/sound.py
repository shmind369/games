# 冒頭と決闘の音をつなぎ、背景の虫の声(bg.wav。30秒・48kHz・ステレオ、自分で用意)を重ねる → full.wav
import numpy as np,json
from scipy.io import wavfile
from scipy.ndimage import minimum_filter1d,uniform_filter1d
SR=48000;rd=lambda p:wavfile.read(p)[1].astype(np.float64)/(32767)
n=lambda t:int(round(t*SR))
o=sum(rd(f'opening/anim/snd/{k}.wav') for k in('flute','foley'))+rd('opening/anim/snd/fight.wav');o=np.concatenate([o[:n(5)],np.zeros((n(2),2)),o[n(5):]])
D=sum(rd(f'duel/anim/snd10/{k}.wav') for k in('foley','fight','hits'));E_=48.;L=n(E_)+len(D);x=np.zeros((L,2));x[:n(E_)]=o[:n(E_)];x[n(E_)-n(.04):n(E_)]*=np.linspace(1,0,n(.04))[:,None];x[n(E_):]+=D
# 虫の声: 30秒を2.5秒ずつ重ねてつなぐ
c=rd('bg.wav')[n(1.0):n(29.9)];f=n(2.5);w=np.sin(np.linspace(0,np.pi/2,f))[:,None];c=c.copy();c[:f]*=w;c[-f:]*=w[::-1];B=np.zeros((L+len(c),2));i=-f
while i<L:
    a=max(0,i);B[a:i+len(c)]+=c[a-i:];i+=len(c)-f
B=B[:L]*10**(-12/20);T=np.arange(L)/SR;B*=(np.clip(T/.9,0,1)*np.clip((L/SR-T)/1.6,0,1))[:,None]
m=x+B;pk=np.maximum.reduceat(np.abs(m).max(1),np.arange(0,L,48));w2=20;g=uniform_filter1d(minimum_filter1d(np.minimum(1,.84/np.maximum(pk,1e-6)),2*w2+1),w2);m*=np.interp(np.arange(L),np.arange(len(g))*48+24,g)[:,None]
db=lambda y:round(20*np.log10(np.sqrt((y**2).mean())+1e-9),1)
print('peak',20*np.log10(np.abs(m).max()),'最大の抑え',20*np.log10(g.min()),'虫',db(B[n(20):n(40)]),'笛',db(o[n(12.5):n(20)]))
wavfile.write('full.wav',SR,np.round(m*32767).astype(np.int16))
