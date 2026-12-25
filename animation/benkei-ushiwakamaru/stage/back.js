// 遠景(山・森・町・五重塔)を描いて透過PNGにする
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:800,height:600}});
const out=await p.evaluate(()=>{const W=7168,H=1024,res={};let sd=1;const R=()=>{sd=(sd*16807)%2147483647;return sd/2147483647},r=(a,b)=>a+(b-a)*R();
const C=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return[c,c.getContext('2d')]};
const wob=(x,s,o=4)=>{let v=0;for(let k=0;k<o;k++)v+=Math.sin(x*(.0011*2.1**k)+s*(k+1)*1.7)/1.8**k;return v};
// 木立: 葉のかたまりを奥から重ねる。月明かりは上の縁
const tree=(g,x,y,s,pal)=>{const n=16;const L=[];for(let i=0;i<n;i++){const a=r(0,6.28),d=Math.sqrt(R());L.push([x+Math.cos(a)*d*s*.62,y-s*.55+Math.sin(a)*d*s*.42,s*r(.20,.34)])}
 const blob=(cx,cy,q,col)=>{g.fillStyle=col;g.beginPath();const m=22;for(let i=0;i<=m;i++){const a=i/m*6.283,k=q*(1+.10*Math.sin(a*7+cx)+r(-.07,.07));g.lineTo(cx+Math.cos(a)*k,cy+Math.sin(a)*k*.9)}g.fill()};
 for(const l of L)blob(...l,pal[0]);const dab=(l,n,lo,hi,z,col)=>{g.fillStyle=col;for(let i=0;i<n;i++){const a=r(-2.9,-.25),k=l[2]*r(lo,hi);g.beginPath();g.ellipse(l[0]+Math.cos(a)*k,l[1]+Math.sin(a)*k*.85,z*r(.7,1.5),z*r(.45,.8),r(-.7,.7),0,7);g.fill()}};for(const l of L)dab(l,26,.15,.95,s*.030,pal[1]);for(const l of L)dab(l,11,.62,1.0,s*.020,pal[2]);g.fillStyle=pal[0];g.fillRect(x-s*.7,y-s*.35,s*1.4,s*.6)};
const glow=(g,x,y,q,a)=>{const G=g.createRadialGradient(x,y,0,x,y,q);G.addColorStop(0,`rgba(255,190,96,${a})`);G.addColorStop(1,'rgba(255,170,70,0)');g.fillStyle=G;g.fillRect(x-q,y-q,2*q,2*q)};
const house=(g,x,y,w,h,lit)=>{g.fillStyle='#141c2e';g.fillRect(x-w*.42,y-h*.55,w*.84,h*.6);g.fillStyle='#1f2b45';g.beginPath();g.moveTo(x-w*.60,y-h*.48);g.quadraticCurveTo(x-w*.36,y-h*.62,x-w*.30,y-h);g.lineTo(x+w*.30,y-h);g.quadraticCurveTo(x+w*.36,y-h*.62,x+w*.60,y-h*.48);g.fill();g.fillStyle='#3a4d78';g.fillRect(x-w*.32,y-h*1.03,w*.64,h*.07);
 if(lit){const n=Math.max(2,w/16|0);for(let i=0;i<n;i++)if(R()<.72){const X=x-w*.36+i*w*.72/n;g.fillStyle=R()<.5?'#ffc873':'#f2a548';g.fillRect(X,y-h*.40,w*.72/n*.72,h*.26);g.fillStyle='#5b3a1c';g.fillRect(X+w*.72/n*.33,y-h*.40,1.6,h*.26)}glow(g,x,y-h*.28,w*.85,.34)}};
const pagoda=(g,x,y,s)=>{const D='#17203a',M='#22304f',E='#5470a8';let w=s*.36,Y=y;for(let i=0;i<5;i++){const fh=s*.105,bw=w*.60;g.fillStyle='#10182b';g.fillRect(x-bw/2,Y-fh,bw,fh);g.fillStyle='#e9a755';for(let k=-1;k<=1;k++)g.fillRect(x+k*bw*.28-bw*.075,Y-fh*.62,bw*.15,fh*.40);g.fillStyle=E;g.fillRect(x-bw*.56,Y-fh*.18,bw*1.12,2.4);glow(g,x,Y-fh*.4,bw*.7,.25);
 const ry=Y-fh,rh=s*.052;g.fillStyle=D;g.beginPath();g.moveTo(x-w*.60,ry-rh*.18);g.quadraticCurveTo(x-w*.42,ry+rh*.42,x,ry+rh*.35);g.quadraticCurveTo(x+w*.42,ry+rh*.42,x+w*.60,ry-rh*.18);g.quadraticCurveTo(x+w*.32,ry-rh*.35,x+w*.22,ry-rh*1.25);g.lineTo(x-w*.22,ry-rh*1.25);g.quadraticCurveTo(x-w*.32,ry-rh*.35,x-w*.60,ry-rh*.18);g.fill();g.strokeStyle=E;g.lineWidth=2.2;g.beginPath();g.moveTo(x-w*.60,ry-rh*.18);g.quadraticCurveTo(x-w*.32,ry-rh*.35,x-w*.22,ry-rh*1.25);g.stroke();g.beginPath();g.moveTo(x+w*.60,ry-rh*.18);g.quadraticCurveTo(x+w*.32,ry-rh*.35,x+w*.22,ry-rh*1.25);g.stroke();Y=ry-rh*1.1;w*=.90}
 g.fillStyle=D;g.beginPath();g.moveTo(x-w*.22,Y);g.lineTo(x,Y-s*.05);g.lineTo(x+w*.22,Y);g.fill();g.fillRect(x-s*.006,Y-s*.27,s*.012,s*.27);for(let i=0;i<8;i++){const q=s*(.020-.0012*i);g.fillRect(x-q,Y-s*(.07+i*.018),2*q,s*.007)}};
const paint=(w,detail,seed)=>{sd=seed;const [c,g]=C(w,H);const base=H-150;
 // 山 3枚
 for(const[y0,a,col,f,rim]of[[detail?330:250,detail?150:70,'#41598f',1.0,'#5a76b3'],[230,80,'#30457a',1.6,'#40588f'],[165,45,'#22335f',2.6,'#2f4474']]){g.beginPath();g.moveTo(0,H);const P=[];for(let x=0;x<=w;x+=6){let m=0;if(detail&&f==1)for(const[q,s,h]of[[.47,430,1],[.555,360,1.12],[.38,520,.55],[.66,560,.6]])m=Math.max(m,h*Math.exp(-(Math.abs((x-q*w)/s)**1.5)));const e=Math.min(1,x/300,(w-x)/300);const y=base-(detail&&f==1?90+m*210:y0*.62+a*.5*wob(x*f,seed+f))-6*wob(x*17,f)*1;P.push([x,base+(y-base)*(.35+.65*e)]);}
  for(const q of P)g.lineTo(...q);g.lineTo(w,H);const G=g.createLinearGradient(0,base-300,0,base);G.addColorStop(0,col);G.addColorStop(1,'#4a659f');g.fillStyle=G;g.fill();g.strokeStyle=rim;g.lineWidth=3;g.beginPath();for(const q of P)g.lineTo(...q);g.stroke()}
 // 奥の木立と町
 const river=x=>detail?Math.exp(-(((x-.50*w)/(w*.085))**2)):0;
 for(let x=-40;x<w+60;x+=r(24,44)){const k=1-river(x)*.65;tree(g,x,base+12,r(70,125)*k,['#1d2b4b','#26375c','#30456f'])}
 for(let i=0;i<(detail?120:26);i++){const x=r(0,w);if(detail||R()<.9)house(g,x,base-r(-22,46)*(1-river(x)*.7),r(52,105),r(34,58),detail?R()<.85:R()<.35)}
 if(detail){pagoda(g,.655*w,base-70,470);pagoda(g,.335*w,base-95,190)}
 for(let x=-60;x<w+80;x+=r(40,80)){const far=Math.abs(x/w-.5)*2;const k=(1-river(x)*.92)*(detail?Math.min(.55+far*1.25,1.45-Math.max(0,far-.7)*2.4):.8);if(k>.2)tree(g,x,base+55,r(120,215)*k,['#121b30','#182440','#22325a'])}
 for(let i=0;i<(detail?170:30);i++){const x=r(0,w),y=base+r(-34,52);const q=r(1.6,3.6);glow(g,x,y,q*7,.45);g.fillStyle='#ffd89a';g.fillRect(x-q/2,y-q/2,q,q*1.3)}
 // 岸(石垣)
 const gap=detail?[.452*w,.548*w]:[-9,-9];g.save();g.beginPath();g.rect(0,0,gap[0],H);g.rect(gap[1],0,w,H);g.clip();g.fillStyle='#111a2e';g.fillRect(0,base+60,w,H);g.fillStyle='#1d2a47';for(let y=base+66;y<H;y+=17)for(let x=-r(0,30);x<w;){const q=r(20,44);g.fillStyle=R()<.5?'#18233d':'#202e4f';g.fillRect(x,y,q-3,14);x+=q}g.fillStyle='#3d5385';g.fillRect(0,base+59,w,4);g.restore();if(detail)g.clearRect(gap[0],base+58,gap[1]-gap[0],H);
 // 川霧
 const G=g.createLinearGradient(0,base-150,0,base+70);G.addColorStop(0,'rgba(82,112,176,0)');G.addColorStop(1,'rgba(82,112,176,.30)');g.globalCompositeOperation='source-atop';g.fillStyle=G;g.fillRect(0,0,w,H);g.globalCompositeOperation='source-over';if(detail){g.globalCompositeOperation='destination-in';const E=g.createLinearGradient(0,0,w,0);E.addColorStop(0,'rgba(0,0,0,0)');E.addColorStop(.06,'#000');E.addColorStop(.94,'#000');E.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=E;g.fillRect(0,0,w,H)}return c.toDataURL('image/png')};
 return[paint(W,true,7),paint(6144,false,23)]});
for(const[i,n]of[[0,'town'],[1,'hills']])require('fs').writeFileSync(`tex/${n}.png`,Buffer.from(out[i].split(',')[1],'base64'));await b.close()})()
