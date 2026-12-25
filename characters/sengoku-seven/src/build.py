import bpy,numpy as np,time,sys,os
from concurrent.futures import ThreadPoolExecutor
from mathutils.bvhtree import BVHTree
from mathutils import Vector
D=os.path.dirname(os.path.abspath(__file__))+'/';sys.path.insert(0,D);os.chdir(D)
import geo,paint
from chars import C,CH
NM=C['file']+'_Sword';KA=CH in('katsuie','nobunaga')
s=.00354;T0=time.time();log=lambda *a:print('[%5.1f]'%(time.time()-T0),*a,flush=True);SZ=2048 if os.environ.get('DRAFT') else 4096
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene
B=lambda v:np.stack([v[:,0],-v[:,2],v[:,1]],1)*s
P=geo.parts;V=[];F=[];Q=[];PID=[];FI=[];o=0
for i,p in enumerate(P):
    f=p['f'];a,b,c=p['v'][f[:,0]],p['v'][f[:,1]],p['v'][f[:,2]];ok=np.linalg.norm(np.cross(b-a,c-a),axis=1)>1e-3;f=f[ok];p['f']=f;FI.append(p['fi'][ok]+i*1000)
    V.append(p['v']);F.append(f+o);Q.append(p['q']);PID.append(np.full(len(f),i));o+=len(p['v'])
V,F,Q,PID=map(np.concatenate,(V,F,Q,PID));VP=np.concatenate([np.full(len(p['v']),i) for i,p in enumerate(P)])
FN=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]);AR=np.linalg.norm(FN,axis=1);FNu=FN/AR[:,None]
def mk(name,v,f):
    m=bpy.data.meshes.new(name);m.from_pydata(B(v).tolist(),[],f.tolist());m.update();ob=bpy.data.objects.new(name,m);sc.collection.objects.link(ob);assert len(m.polygons)==len(f);return ob
def act(ob): bpy.ops.object.select_all(action='DESELECT');ob.select_set(True);bpy.context.view_layer.objects.active=ob
al=mk('All',V,F);al.data.uv_layers.new(name='UVMap');act(al);bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=.6,island_margin=.0012,area_weight=.2);bpy.ops.object.mode_set(mode='OBJECT')
uv=np.empty(len(F)*6,np.float32);al.data.uv_layers[0].data.foreach_get('uv',uv);uv=uv.reshape(-1,3,2).astype(float);log('uv',len(F),'tris')
# ambient occlusion with Cycles
sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=24;sc.world=bpy.data.worlds.new('W');sc.world.light_settings.distance=.22
AS=1024;im=bpy.data.images.new('ao',AS,AS,float_buffer=True);m=bpy.data.materials.new('b');m.use_nodes=True;t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=im;m.node_tree.nodes.active=t;al.data.materials.append(m)
bpy.ops.object.bake(type='AO',margin=6);AO=np.empty(AS*AS*4,np.float32);im.pixels.foreach_get(AO);AO=AO.reshape(AS,AS,4)[...,0];log('ao',AO.mean())
from scipy import ndimage
AO=ndimage.gaussian_filter(AO,.8)
# texture bake
rng=np.random.default_rng(5);tone=1+rng.uniform(-.05,.05,1000*len(P))[np.concatenate(FI)]
q=np.array([p['paint'] in('blade','capeC','capeCi','face','plate','sode','ctrim') or p['paint'][:4]in('cape','coat') for p in P])[PID];tone[q]=1+(tone[q]-1)*.2;tone*=1+.10*FNu[:,1]*(~q)+.05*np.abs(FNu[:,0])*(~q)
img=np.zeros((SZ,SZ,3),np.float32);mask=np.zeros((SZ,SZ),bool);U=uv*SZ-.5
def ras(ts):
    X_=[];Y_=[];L_=[];T_=[]
    for t in ts:
        a,b,c=U[t];lo=np.maximum(np.floor(U[t].min(0)).astype(int)-1,0);hi=np.minimum(np.ceil(U[t].max(0)).astype(int)+1,SZ-1);X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));X=X.ravel();Y=Y.ravel();den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(den)<1e-9: continue
        l0=((b[1]-c[1])*(X-c[0])+(c[0]-b[0])*(Y-c[1]))/den;l1=((c[1]-a[1])*(X-c[0])+(a[0]-c[0])*(Y-c[1]))/den;l2=1-l0-l1;e=min(.35,1.0/np.sqrt(abs(den)+1e-9));k=np.minimum(np.minimum(l0,l1),l2)>-e
        X_.append(X[k]);Y_.append(Y[k]);L_.append(np.stack([l0,l1,l2],1)[k]);T_.append(np.full(k.sum(),t))
    return [np.concatenate(a) for a in(X_,Y_,L_,T_)]
def job(i):
    ts=np.nonzero(PID==i)[0];X,Y,L,T=ras(ts);w=np.clip(L,0,1);w/=w.sum(1)[:,None];p=(V[F[T]]*w[...,None]).sum(1);qq=(Q[F[T]]*w[...,None]).sum(1);ed=np.maximum(-L.min(1),0)
    c=paint.go(P[i]['paint'],p,FNu[T],qq)*tone[T][:,None];a=AO[np.clip((Y+.5)*AS//SZ,0,AS-1).astype(int),np.clip((X+.5)*AS//SZ,0,AS-1).astype(int)];a=np.ones_like(a) if P[i]['name'] in('blade','habaki') else a;k=np.clip(1-a,0,1)[:,None]*.62;tint=np.array([.42,.30,.32]) if P[i]['paint'] not in('skin','face','ear') else np.array([.72,.45,.36])
    return X,Y,np.clip(c*(1-k)+c*tint*k,0,1),ed
with ThreadPoolExecutor(4) as ex: R=list(ex.map(job,range(len(P))))
for ps in(1,0):
    for X,Y,c,ed in R: k=ed>0 if ps else ed<=0;img[Y[k],X[k]]=c[k];mask[Y[k],X[k]]=True
ii=ndimage.distance_transform_edt(~mask,return_distances=False,return_indices=True);img=img[ii[0],ii[1]]
IM=bpy.data.images.new(NM+'_Color',SZ,SZ);IM.pixels.foreach_set(np.concatenate([img,np.ones((SZ,SZ,1),np.float32)],2).ravel());IM.filepath_raw=D+'color_'+CH+'.png';IM.file_format='PNG';IM.save();IM.pack();log('texture')
bpy.data.objects.remove(al,do_unlink=True)
# ------------------------------------------------ armature
J=[('Root',None,(0,0,0),(0,25,0)),('Hips','Root',(0,272,4),(0,292,5)),('Spine','Hips',(0,292,5),(0,328,4)),('Chest','Spine',(0,328,4),(0,388,-6)),('Neck','Chest',(0,388,-6),(0,408,-4)),('Head','Neck',(0,408,-4),(0,478,-4)),('Topknot','Head',(0,480,-11),(0,512,-14)),('Katana','Hips',tuple(geo.Ts),tuple(geo.En)),('Sword','Katana',tuple(geo.Ts),tuple(geo.Ts+geo.d*60))]
for sd,g in(('Left',1),('Right',-1)):
    m=lambda x,y,z:(g*x,y,z)
    J+=[(sd+'Shoulder','Chest',m(10,378,-5),m(50,362,-3)),(sd+'UpperArm',sd+'Shoulder',m(50,362,-3),m(121,361,-3)),(sd+'Forearm',sd+'UpperArm',m(121,361,-3),m(184,360.5,-3)),(sd+'Hand',sd+'Forearm',m(184,360.5,-3),m(212,361.5,-3)),
     (sd+'UpperLeg','Hips',m(24,266,4),m(45,120,2)),(sd+'LowerLeg',sd+'UpperLeg',m(45,120,2),m(52,34,-2)),(sd+'Foot',sd+'LowerLeg',m(52,34,-2),m(58,9,34)),(sd+'Toe',sd+'Foot',m(58,9,34),m(62,6,57))]
    for n,z,r,L in geo.FI: J+=[(sd+n+'1',sd+'Hand',m(212,361.8,z),m(212+L*.5,361.2,z)),(sd+n+'2',sd+n+'1',m(212+L*.5,361.2,z),m(212+L,359.7,z))]
    J+=[(sd+'Thumb1',sd+'Hand',m(188,361,4),m(199,357.2,14)),(sd+'Thumb2',sd+'Thumb1',m(199,357.2,14),m(213,352,20.5))]
if KA:
    cp=lambda x,t:(x*(1+t*(1.1 if x==0 else 1.12)),388-311*t if x==0 else 390-282*t,-36-75*t if x==0 else -22-58*t)
    for n,x in(('CapeC',0),('CapeL',70),('CapeR',-70)):
        for k in range(3): J.append((n+str(k+1),'Chest' if k==0 else n+str(k),cp(x,k/3),cp(x,(k+1)/3)))
else:
    for sd,g in(('Left',1),('Right',-1)):
        m=lambda x,y,z:(g*x,y,z)
        J+=[(sd+'CoatFront1',sd+'UpperLeg',m(58,270,46),m(72,190,56)),(sd+'CoatFront2',sd+'CoatFront1',m(72,190,56),m(78,119,57)),(sd+'CoatBack1','Hips',m(38,270,-38),m(52,190,-50)),(sd+'CoatBack2',sd+'CoatBack1',m(52,190,-50),m(56,118,-54))]
if CH=='tokichiro': J=[('Headband','Head',(0,446,-48),(0,405,-53)) if j[0]=='Topknot' else j for j in J]
if CH=='katsuie':
    k=lambda p,n:tuple(np.array(p)*([1.10,1,1.10] if n[:4]=='Cape' else [1.07,1,1.06] if 'Leg' in n or 'Foot' in n or 'Toe' in n else [1,1,1]));J=[(n,p,k(a,n),k(b,n)) for n,p,a,b in J]
names=[j[0] for j in J];ix={n:i for i,n in enumerate(names)}
arm=bpy.data.armatures.new('Armature');ao=bpy.data.objects.new('Armature',arm);sc.collection.objects.link(ao);act(ao);bpy.ops.object.mode_set(mode='EDIT')
for n,p,a,b in J:
    e=arm.edit_bones.new(n);e.head=[k*s for k in(a[0],-a[2],a[1])];e.tail=[k*s for k in(b[0],-b[2],b[1])];e.roll=0
    if p:e.parent=arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
# ------------------------------------------------ analytic weights
st=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1));W=np.zeros((len(V),len(names)))
def chain(m,t,ns,cuts): # t rising; cuts: list of (a,b) between consecutive bones
    r=np.ones(m.sum());
    for n,c in zip(ns,cuts+[None]):
        k=st(*c,t[m]) if c else 0;W[m,ix[n]]+=r*(1-k);r=r*k
x,y,z=V.T
def capew(m):
    R=np.zeros((m.sum(),len(names)));t=(388-y[m])/311;hx=np.abs(x[m])/np.maximum(82+103*t,1);r=st(.18,.62,hx);R[:,ix['Chest']]=1-st(.03,.15,t);c=[st(.03,.15,t)*(1-st(.26,.42,t)),st(.26,.42,t)*(1-st(.58,.76,t)),st(.26,.42,t)*st(.58,.76,t)]
    for k in range(3): R[:,ix['CapeC%d'%(k+1)]]=c[k]*(1-r);R[:,ix['CapeL%d'%(k+1)]]=c[k]*r*(x[m]>0);R[:,ix['CapeR%d'%(k+1)]]=c[k]*r*(x[m]<=0)
    return R
for i,p in enumerate(P):
    m=VP==i;w=p['w'];k0=w[0] if isinstance(w,tuple) else w
    if k0=='torso': chain(m,y,['Hips','Spine','Chest'],[(284,304),(318,346)])
    elif k0 in('hips','head','katana','sword','knot'): W[m,ix[{'hips':'Hips','head':'Head','katana':'Katana','sword':'Sword','knot':'Headband' if CH=='tokichiro' else 'Topknot'}[k0]]]=1
    elif k0=='neck': chain(m,y,['Chest','Neck','Head'],[(384,396),(404,414)])
    elif k0=='leg':
        sd=w[1];chain(m,-y,[('Hips'),sd+'UpperLeg',sd+'LowerLeg',sd+'Foot'],[(-276,-236),(-132,-112),(-40,-28)])
        if p['name'].startswith('foot'): W[m]=0;t=st(22,38,z[m]);W[m,ix[sd+'Foot']]=1-t;W[m,ix[sd+'Toe']]=t
        if p['name'].startswith('ank'): W[m]=0;W[m,ix[sd+'LowerLeg']]=1
        if p['name'].startswith('knee'): W[m]=0;W[m,ix[sd+'UpperLeg']]=W[m,ix[sd+'LowerLeg']]=.5
    elif k0=='arm':
        sd=w[1];chain(m,np.abs(x),['Chest',sd+'Shoulder',sd+'UpperArm',sd+'Forearm'],[(30,42),(44,64),(112,131)])
        if p['name'].startswith('elb'): W[m]=0;W[m,ix[sd+'UpperArm']]=W[m,ix[sd+'Forearm']]=.5
        if p['name'].startswith('wri'): W[m]=0;W[m,ix[sd+'Forearm']]=1
    elif k0=='hand': W[m,ix[w[1]+'Hand']]=1
    elif k0=='finger': sd,n,c=w[1:];t=st(c-2.5,c+2.5,np.abs(x[m]));W[m,ix[sd+n+'1']]=1-t;W[m,ix[sd+n+'2']]=t
    elif k0=='skirt':
        t=st(-279,-240,-y[m])*np.where(z[m]<-15,.6,1);r=st(-13,13,x[m]);W[m,ix['Hips']]=1-t;W[m,ix['LeftUpperLeg']]=t*r;W[m,ix['RightUpperLeg']]=t*(1-r)
    elif k0=='mantle':
        kb=st(18,34,-z[m]);wc=capew(m)
        t=.42*st(48,92,np.abs(x[m]))
        for sd,g in(('Left',1),('Right',-1)): W[m,ix[sd+'UpperArm']]=t*(x[m]*g>0)*.6;W[m,ix[sd+'Shoulder']]=t*(x[m]*g>0)*.4
        W[m,ix['Chest']]=1-t;W[m]=W[m]*(1-kb)[:,None]+wc*kb[:,None]
    elif k0=='coat':
        chain(m,y,['Hips','Spine','Chest'],[(284,304),(318,346)]);t=.42*st(50,92,np.abs(x[m]))*st(340,372,y[m]);U_=W[m]*(1-t)[:,None]
        for sd,g in(('Left',1),('Right',-1)): U_[:,ix[sd+'UpperArm']]+=t*(x[m]*g>0)*.6;U_[:,ix[sd+'Shoulder']]+=t*(x[m]*g>0)*.4
        lw=st(-282,-236,-y[m]);fr=st(-26,26,z[m]);r=st(-16,16,x[m]);lo=st(-206,-168,-y[m]);U_*=(1-lw)[:,None]
        for sd,q in(('Left',r),('Right',1-r)):
            U_[:,ix[sd+'CoatFront1']]+=lw*q*fr*(1-lo);U_[:,ix[sd+'CoatFront2']]+=lw*q*fr*lo;U_[:,ix[sd+'UpperLeg']]+=lw*q*(1-fr)*.85;U_[:,ix[sd+'CoatBack1']]+=lw*q*(1-fr)*.15*(1-lo);U_[:,ix[sd+'CoatBack2']]+=lw*q*(1-fr)*.15*lo
        W[m]=U_
    elif k0=='cape':
        W[m]=capew(m)
    else: raise KeyError(k0)
idx=np.argsort(-W,1)[:,:4];M=np.zeros_like(W);np.put_along_axis(M,idx,np.take_along_axis(W,idx,1),1);W=M/M.sum(1)[:,None]
# welded smooth normals for the outline
key=np.round(V*50).astype(np.int64);g=np.array([p['name'].split('_')[0] for p in P]);gu=np.unique(g,return_inverse=True)[1][VP];_,wi=np.unique(np.c_[key,gu],axis=0,return_inverse=True);wi=wi.ravel();SN=np.zeros((wi.max()+1,3))
for k in range(3):
    a=V[F[:,(k+1)%3]]-V[F[:,k]];b=V[F[:,(k+2)%3]]-V[F[:,k]];an=np.arccos(np.clip((a*b).sum(1)/(np.linalg.norm(a,axis=1)*np.linalg.norm(b,axis=1)+1e-12),-1,1));np.add.at(SN,wi[F[:,k]],FNu*an[:,None])
SN=(SN/(np.linalg.norm(SN,axis=1)[:,None]+1e-12))[wi]
def mat(name,img=None,col=None,alpha=False,cull=True):
    m=bpy.data.materials.new(name);m.use_nodes=True;nt=m.node_tree;b=[n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'][0];b.inputs['Roughness'].default_value=.85;b.inputs['Specular IOR Level'].default_value=.2
    if img:
        t=nt.nodes.new('ShaderNodeTexImage');t.image=img;nt.links.new(t.outputs['Color'],b.inputs['Base Color'])
        if alpha:nt.links.new(t.outputs['Alpha'],b.inputs['Alpha'])
    if col:b.inputs['Base Color'].default_value=(*[c**2.2 for c in col],1)
    m.use_backface_culling=cull;return m
def finish(ob,w,mt):
    ob.data.materials.append(mt)
    for j,n in enumerate(names):
        nz=np.nonzero(w[:,j]>1e-4)[0]
        if len(nz):
            vg=ob.vertex_groups.new(name=n)
            for i in nz: vg.add([int(i)],float(w[i,j]),'REPLACE')
    ob.parent=ao;md=ob.modifiers.new('Armature','ARMATURE');md.object=ao
MT=mat(NM,IM);OM=mat('Outline_Mat',col=(.09,.07,.08));PG=np.array([p['grp'] for p in P])
for gn in('Body','Hair','Cape' if KA else 'Coat','Katana','Sword'):
    fm=PG[PID]==gn;f=F[fm];u,inv=np.unique(f,return_inverse=True);f=inv.reshape(-1,3);ob=mk(gn,V[u],f);ob.data.uv_layers.new(name='UVMap').data.foreach_set('uv',uv[fm].astype(np.float32).ravel());ob.data.shade_flat();finish(ob,W[u],MT)
    ob=mk('Outline_'+gn,V[u]+SN[u]*np.where(np.isin(VP[u],[i for i,p in enumerate(P) if p['name']=='blade']),.2,.42)[:,None],f[:,::-1]);ob.data.shade_smooth();finish(ob,W[u],OM)
# ------------------------------------------------ face decals
from PIL import Image
fm=np.isin(PID,[i for i,p in enumerate(P) if p['name'] in('head','nose')]);bv=BVHTree.FromPolygons(V.tolist(),F[fm].tolist());A=np.array(Image.open(D+'face_'+CH+'.png'))[...,3];G=56;EX=['Neutral','Smile','Angry','Surprise','Pain','Laugh','Blink']
cx=np.linspace(417,697,G+1);cy=np.linspace(450,730,G+1);CX,CY=[a.ravel() for a in np.meshgrid(cx,cy)];SV=np.zeros((len(CX),3));ok=np.zeros(len(CX),bool)
for i,(a,b) in enumerate(zip(CX,CY)):
    q=Vector(((a-557)/6,528-b/6,80));hit=bv.ray_cast(q,Vector((0,0,-1)))
    if hit[0] is not None: SV[i]=np.array(hit[0])+[0,0,.30];ok[i]=True
v_=[];f_=[];u_=[];e_=[];o=0
for e in range(7):
    r,c=divmod(e,4);fs=[]
    for j in range(G):
        for i in range(G):
            q=[j*(G+1)+i,(j+1)*(G+1)+i,(j+1)*(G+1)+i+1,j*(G+1)+i+1]
            if ok[q].all() and A[r*1024+j*1024//G:r*1024+(j+1)*1024//G+1,c*1024+i*1024//G:c*1024+(i+1)*1024//G+1].max()>8: fs+=[(q[0],q[1],q[2]),(q[0],q[2],q[3])]
    fs=np.array(fs);u,inv=np.unique(fs,return_inverse=True);v_.append(SV[u]);f_.append(inv.reshape(-1,3)+o);o+=len(u);e_.append(np.full(len(u),e));u_.append(np.stack([(c+(CX[u]-417)/280)/4,1-(r+(CY[u]-450)/280)/2],1))
v_,f_,u_,e_=map(np.concatenate,(v_,f_,u_,e_));H=np.array([0,0,-16.]);base=v_+np.where((e_>0)[:,None],H,0);fo=mk('Face',base,f_);fo.data.uv_layers.new(name='UVMap').data.foreach_set('uv',u_[f_].astype(np.float32).ravel());w=np.zeros((len(v_),len(names)));w[:,ix['Head']]=1;fi=bpy.data.images.load(D+'face_'+CH+'.png');fi.pack();fo.data.shade_smooth();fo.data.normals_split_custom_set_from_vertices([(0,-1,0)]*len(v_));finish(fo,w,mat('Face',fi,alpha=True))
fo.shape_key_add(name='Basis')
for e in range(1,7): k=fo.shape_key_add(name=EX[e]);k.value=0;co=np.where((e_==0)[:,None],v_+H,np.where((e_==e)[:,None],v_,base));k.data.foreach_set('co',B(co).astype(np.float32).ravel())
log({ob.name:len(ob.data.polygons) for ob in sc.objects if ob.type=='MESH'},'bones',len(names))
for ob in list(bpy.data.images): 
    if ob.name=='ao': bpy.data.images.remove(ob)
bpy.ops.wm.save_as_mainfile(filepath=D+NM+'.blend',compress=True)
bpy.ops.export_scene.gltf(filepath=D+NM+'.glb',export_format='GLB',export_morph=True,export_morph_normal=False,export_skins=True,export_animations=False,export_yup=True);log('done',os.path.getsize(D+NM+'.glb')//1024,'KB')
