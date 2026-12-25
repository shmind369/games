// node shots.js model out.png mode
const {chromium}=require('playwright');const open=require('./serve');const fs=require('fs');const cp=require('child_process');
const [,,model,out,mode='cmp',ex='']=process.argv;
const M={ // w,h,cx,cy,half,az,el,persp
 cmp:[[1000,1100,0,.925,.98,0],[600,1100,-.05,.925,.98,90],[1000,1100,0,.925,.98,180]],
 torso:[[1000,900,0,1.2,.40,0],[700,900,-.02,1.2,.40,90],[1000,900,0,1.2,.40,180]],
 legs:[[800,900,0,.45,.50,0],[700,900,-.05,.45,.50,90],[800,900,0,.45,.50,180]],
 head:[[600,700,0,1.60,.26,0],[600,700,0,1.60,.26,90],[600,700,0,1.60,.26,180],[600,700,0,1.60,.26,38,5]],
 face:[[430,430,0,1.555,.17,0]],
 per:[[800,900,0,.93,1.1,-32,8,28],[800,900,0,.93,1.1,35,8,28],[800,900,0,.93,1.1,150,8,28]],
};
(async()=>{const {b,p}=await open(chromium,model,{page:'view.html'+(ex.includes('pbr')?'?pbr':'')});let i=0;const L=[];
 const E=ex&&!ex.includes('pbr')?ex.split(','):[''];
 if(process.env.POSE)await p.evaluate(P=>window.pose(P),JSON.parse(process.env.POSE));
 for(const e of E)for(const a of M[mode]){ if(e)await p.evaluate(e=>window.expr(e),e); const d=await p.evaluate(a=>window.shot(...a),a);const f=`${__dirname}/_s_${process.pid}_${i++}.png`;fs.writeFileSync(f,Buffer.from(d.split(',')[1],'base64'));L.push(f);}
 await b.close();cp.execSync(`ffmpeg -v error -y ${L.map(f=>'-i '+f).join(' ')} -filter_complex hstack=${L.length} ${out}`);L.forEach(f=>fs.unlinkSync(f));})();
