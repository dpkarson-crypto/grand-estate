import warnings; warnings.filterwarnings('ignore')
from build import *
from PIL import ImageFilter
from multiprocessing import Pool
import os
T=A+'textures/'
KEEP=['root','spine03','spine01','neck01','head','upperarm01.L','lowerarm01.L','wrist.L','upperarm01.R','lowerarm01.R','wrist.R','upperleg01.L','lowerleg01.L','foot.L','upperleg01.R','lowerleg01.R','foot.R']
PAR={b['name']:b['parent'] for b in BM['bones']}
SPECIAL={'pelvis.L':'root','pelvis.R':'root','spine05':'root','spine04':'spine03','spine02':'spine01','shoulder01.L':'spine01','shoulder01.R':'spine01'}
def home(b):
    while b not in KEEP: b=SPECIAL.get(b) or PAR[b]
    return KEEP.index(b)
B2=np.array([home(b['name']) for b in BM['bones']])
W=np.zeros((19158,17),np.float32)
owner=np.repeat(np.arange(19158),np.diff(BA['wOff'])); np.add.at(W,(owner,B2[BA['wBone']]),BA['wVal'])
W/=np.maximum(W.sum(1,keepdims=True),1e-6)
joint=lambda P,n:P[BM['joints'][n]].mean(0)

def curl(P):
    """Relax the hands: bend each finger joint a little, so nobody stands with flat palms."""
    P=P.copy()
    ids={b['name']:i for i,b in enumerate(BM['bones'])}
    for side in 'LR':
        a=joint(P,f'finger2-1.{side}____head'); b=joint(P,f'finger5-1.{side}____head'); wr=joint(P,f'wrist.{side}____head')
        axis=(b-a)/np.linalg.norm(b-a)
        tip=(joint(P,f'finger3-1.{side}____head')-wr)
        for f in range(1,6):
            chain=[f'finger{f}-{k}.{side}' for k in (1,2,3)]
            for k,ang in enumerate([.42,.6,.4] if f>1 else [0,.1,.15]):
                w=np.zeros(19158,np.float32); own=set(ids[c] for c in chain[k:]); m=np.isin(BA['wBone'],list(own)); np.add.at(w,owner[m],BA['wVal'][m])
                pivot=joint(P,chain[k]+'____head')
                s=1 if side=='L' else -1
                best=None
                for sg in (1,-1):
                    c,sn=np.cos(ang*sg),np.sin(ang*sg); v=P-pivot
                    r=v*c+np.cross(axis,v)*sn+axis*(v@axis)[:,None]*(1-c)
                    e=(r+pivot); t=joint(e,chain[2]+'____tail')
                    # Palms face the body, so a curl brings the tips inward.
                    score=abs(t[0]); 
                    if best is None or score<best[0]: best=(score,e)
                P=P+(best[1]-P)*w[:,None]
    return P

SL={'head':(0,0,384,704),'body':(384,0,320,320),'hair':(704,0,320,320),'shoes':(384,320,192,192),'eyes':(576,320,192,192),'brows':(768,320,192,192),'outfit':(512,512,512,512),'hat':(0,704,320,320)}
HEAD=(.625,.17,1.,.862)
def put(atlas,img,slot):
    x,y,w,h=SL[slot]; atlas.paste(img.resize((w,h),Image.LANCZOS),(x,y))
def uvto(uv,slot,src=(0,0,1,1)):
    x,y,w,h=SL[slot]; u=(uv[:,0]-src[0])/(src[2]-src[0]); v=((1-uv[:,1])-src[1])/(src[3]-src[1])
    e=1.2; return np.stack([(x+np.clip(u*w,e,w-e))/1024,(y+np.clip(v*h,e,h-e))/1024],1)
def bleed(img,grow=8):
    """Spread colour under transparent edges, so hair has no pale outline."""
    img=img.convert('RGBA'); a=np.asarray(img).astype(np.float32); al=a[...,3:]/255
    rgb=a[...,:3]*al; w=al.copy()
    for r in (3,9,30):
        k=ImageFilter.BoxBlur(r)
        b=np.stack([np.asarray(Image.fromarray(np.uint8(np.clip(rgb[...,c],0,255))).filter(k)) for c in range(3)],-1).astype(np.float32); bw=np.asarray(Image.fromarray(np.uint8(w[...,0]*255)).filter(k)).astype(np.float32)[...,None]/255
        fill=(w<.02)&(bw>.004); rgb=np.where(fill,b/np.maximum(bw,1e-3),np.where(w>=.02,rgb,0)) if r==3 else np.where(fill,b/np.maximum(bw,1e-3),rgb); w=np.where(fill,1,w)
    col=np.where(al>.02,a[...,:3],np.clip(rgb,0,255)); mean=(a[...,:3]*al).sum((0,1))/max(al.sum(),1); col=np.where((al<=.02)&(rgb.sum(-1,keepdims=True)<3),mean,col)
    return Image.fromarray(np.uint8(np.concatenate([col,a[...,3:]],-1)))
EMBLEM={'male_casualsuit02':[((.45,.09,.59,.24),(.45,.24))],'male_casualsuit04':None,'male_casualsuit06':None}
def cloth(oid,mat):
    name=mat.get('dye') or mat['diffuse']; img=Image.open(T+name).convert('RGB').resize((1024,1024),Image.LANCZOS)
    for r in LOGO.get(oid,[]):
        x0,y0,x1,y1=[int(v*1024) for v in r]; a=np.asarray(img).astype(np.float32).copy()
        # Fill from the cloth on either side, and keep the weave.
        l=a[y0:y1,x0-8:x0].mean((0,1)); q=a[y0:y1,x1:x1+8].mean((0,1)); t=np.linspace(0,1,x1-x0)[None,:,None]
        a[y0:y1,x0:x1]=l*(1-t)+q*t+np.random.default_rng(1).normal(0,2.5,(y1-y0,x1-x0,1)); img=Image.fromarray(np.uint8(np.clip(a,0,255)))
    return img
LOGO={'male_casualsuit02':[(.455,.07,.66,.265)],'female_casualsuit02':[(.70,.13,.90,.33)],'female_casualsuit01':[(.70,.13,.90,.33)],'male_casualsuit04':[(.475,.09,.65,.27)],'male_casualsuit06':[(.44,.08,.78,.23),(.13,.08,.38,.2)]}
MOOD={k:v for k,v in {'expression/units/caucasian/mouth-corner-puller':.35,'expression/units/caucasian/eyebrows-left-inner-up':.35,'expression/units/caucasian/eyebrows-right-inner-up':.35}.items() if k in TM['targets']}
CHARS=[
 dict(id='m1',race='caucasian',g='male',age='young',outfit='male_casualsuit02',hair='short02',shoes='shoes05',skin='young_caucasian_male',height=.12),
 dict(id='m2',race='african',g='male',age='young',outfit='male_casualsuit04',hair='short04',shoes='shoes05',skin='young_african_male',height=.05,muscle='max'),
 dict(id='m3',race='asian',g='male',age='mid',outfit='male_casualsuit06',hair='short01',shoes='shoes06',skin='middleage_asian_male'),
 dict(id='m4',race='caucasian',g='male',age='old',outfit='male_casualsuit03',hair='short03',shoes='shoes01',skin='old_caucasian_male',height=.08),
 dict(id='m5',race='caucasian',g='male',age='mid',outfit='male_casualsuit05',hair='short02',hat='fedora01',shoes='shoes02',skin='middleage_caucasian_male',weight='max'),
 dict(id='m6',race='caucasian',g='male',age='mid',outfit='male_elegantsuit01',hair='short04',shoes='shoes04',skin='middleage_caucasian_male',height=.05),
 dict(id='m7',race='african',g='male',age='mid',outfit='male_worksuit01',hair='short03',shoes='shoes02',skin='middleage_african_male'),
 dict(id='f1',race='caucasian',g='female',age='young',outfit='female_casualsuit02',hair='ponytail01',shoes='shoes06',skin='young_caucasian_female'),
 dict(id='f2',race='african',g='female',age='young',outfit='female_sportsuit01',hair='rehmanpolanski_hair_bun_brown',shoes='shoes05',skin='young_african_female'),
 dict(id='f3',race='asian',g='female',age='mid',outfit='female_casualsuit01',hair='bob02',shoes='shoes06',skin='middleage_asian_female'),
 dict(id='f4',race='caucasian',g='female',age='old',outfit='female_elegantsuit01',hair='toigo_inverted_bob',shoes='shoes01',skin='old_caucasian_female'),
 dict(id='f5',race='asian',g='female',age='young',outfit='toigo_halter_dress_midi',hair='long01',shoes='shoes03',skin='young_asian_female',height=.2),
 dict(id='f6',race='african',g='female',age='mid',outfit='toigo_halter_dress_with_fluted_skirt',hair='afro01',shoes='shoes03',skin='middleage_african_female'),
 dict(id='f7',race='caucasian',g='female',age='mid',outfit='toigo_female_double-breasted_suit',hair='toigo_blunt_bob',shoes='shoes04',skin='middleage_caucasian_female'),
]
def find(kind,i): return next(o for o in CAT[kind] if o['id']==i)
def make(c):
    P=curl(body(c['race'],c['g'],c['age'],weight=c.get('weight','average'),muscle=c.get('muscle','average'),height=c.get('height',0),ideal=.15 if c['g']=='male' else .5,extra=MOOD))
    atlas=Image.new('RGBA',(1024,1024),(128,128,128,255)); hidden=np.zeros(19158,bool)
    V=[];U=[];WW=[];Z=[];F=[]; n=0
    def add(pos,w,tris_v,tris_uv,uv,zone):
        nonlocal n
        key=tris_v.astype(np.int64)*1000003+tris_uv; k,first,inv=np.unique(key.ravel(),return_index=True,return_inverse=True)
        vi=tris_v.ravel()[first]; ui=tris_uv.ravel()[first]
        V.append(pos[vi]);WW.append(w[vi]);U.append(uv[ui]);Z.append(zone[vi] if isinstance(zone,np.ndarray) else np.full(len(vi),zone)); F.append(inv.reshape(-1,3)+n); n+=len(vi)
    def tri(fv,fu,sizes=None):
        if sizes is None or (sizes==4).all() and len(fv)%4==0 and len(sizes)*4==len(fv): q=fv.reshape(-1,4); u=fu.reshape(-1,4)
        else: q=fv.reshape(-1,4); u=fu.reshape(-1,4)
        t=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]); tu=np.concatenate([u[:,[0,1,2]],u[:,[0,2,3]]]); ok=(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,0]!=t[:,2]); return t[ok],tu[ok]
    def garment(o,slot,img,zone):
        m,a,pos,r,w=fit(P,o['file'])
        sw=(W[r]*w[:,:,None]).sum(1); sw=np.maximum(sw,0); sw/=np.maximum(sw.sum(1,keepdims=True),1e-6)
        if a['faceVerts'].size!=a['faceSizes'].size*4: raise Exception('sizes')
        t,tu=tri(a['faceVerts'],a['faceUVs']); put(atlas,img,slot)
        uv=a['uvs'].reshape(-1,2); uv=np.where((uv<0)|(uv>1),uv%1,uv)
        if callable(zone):
            # A garment sheet holds separate pieces. Each piece is shirt or trousers as a whole.
            par=np.arange(len(uv))
            def root(i):
                while par[i]!=i: par[i]=par[par[i]]; i=par[i]
                return i
            for x,y,w3 in tu:
                rx,ry,rz=root(x),root(y),root(w3); par[ry]=rx; par[root(rz)]=rx
            piece=np.array([root(i) for i in range(len(uv))]); hh={}
            for tv,tt in zip(t,tu): hh.setdefault(piece[tt[0]],[]).append(pos[tv,1].mean())
            zz={k:int(zone(np.array([[0,np.mean(v),0]]))[0]) for k,v in hh.items()}
            tz=np.array([zz[piece[tt[0]]] for tt in tu])
            for zid in (1,2):
                if (tz==zid).any(): add(pos,sw,t[tz==zid],tu[tz==zid],uvto(uv,slot),zid)
            hidden[a['deleteVerts'].astype(int)]=True; return
        add(pos,sw,t,tu,uvto(uv,slot),zone); hidden[a['deleteVerts'].astype(int)]=True
    hip=joint(P,'upperleg01.L____head')[1]
    o=find('outfits',c['outfit']); dress='dress' in c['outfit'] or 'suit_' in c['outfit'] or c['outfit'] in('male_elegantsuit01','toigo_female_double-breasted_suit','male_worksuit01')
    waist=hip+.55
    if c['outfit'].endswith('double-breasted_suit') or c['outfit']=='male_elegantsuit01': waist=hip-.35
    z=1 if 'dress' in c['outfit'] or c['outfit']=='male_worksuit01' else (lambda pos:np.where(pos[:,1]>waist,1,2))
    garment(o,'outfit',cloth(c['outfit'],o['material']).convert('RGBA'),z)
    if c['shoes']:
        s=find('shoes',c['shoes']); garment(s,'shoes',Image.open(T+s['material']['diffuse']).convert('RGB').convert('RGBA'),0)
    h=find('hair',c['hair']); garment(h,'hair',bleed(Image.open(T+(h['material'].get('dye') or h['material']['diffuse'])).convert('RGBA').resize((1024,1024))),3)
    if c.get('hat'): ht=find('hats',c['hat']); garment(ht,'hat',Image.open(T+ht['material']['diffuse']).convert('RGB').convert('RGBA'),0)
    e=dict(file=CAT['eyeMesh']) if isinstance(CAT['eyeMesh'],str) else CAT['eyeMesh']
    ef='proxies/eyes_low-poly.pack'; garment(dict(file=ef),'eyes',Image.open(T+f"eyes_{'brown' if c['race']!='caucasian' else ['blue','green','grey'][len(c['hair'])%3]}.png").convert('RGB').convert('RGBA'),0)
    garment(dict(file='proxies/eyebrows_eyebrow%s.pack'%('001' if c['g']=='male' else '006')),'brows',bleed(Image.open(T+'eyebrows_eyebrow%s.png'%('001' if c['g']=='male' else '006')).convert('RGBA').resize((512,512))),0)
    # Skin that shows. The helper geometry past 13380 is only for fitting clothes.
    sk=find('skins',c['skin']); img=Image.open(T+sk['material']['diffuse']).convert('RGB'); s=img.size[0]
    put(atlas,img.crop([int(v*s) for v in HEAD]).convert('RGBA'),'head'); put(atlas,img.convert('RGBA'),'body')
    fv=BA['faceVerts'].reshape(-1,4); fu=BA['faceUVs'].reshape(-1,4); keep=(fv<13380).all(1)&~hidden[fv].all(1); uv=BA['uvs'].reshape(-1,2)
    face=np.array([(uv[f][:,0]>.632).all() and ((1-uv[f][:,1])>.175).all() and ((1-uv[f][:,1])<.86).all() for f in fu])
    for m,slot,src in((face,'head',HEAD),(~face,'body',(0,0,1,1))):
        t,tu=tri(fv[keep&m].ravel(),fu[keep&m].ravel()); add(P,W,t,tu,uvto(uv,slot,src),0)
    V=np.concatenate(V);U=np.concatenate(U);WW=np.concatenate(WW);Z=np.concatenate(Z);F=np.concatenate(F)
    low=V[:,1].min(); J=np.stack([joint(P,b+'____head') for b in KEEP]); tips=np.stack([joint(P,f'finger3-1.{s}____head') for s in 'LR'])
    f=lambda a:(a-[0,low,0])/10
    # Smooth normals across texture seams, from welded positions.
    q,inv=np.unique(np.round(V,3),axis=0,return_inverse=True); inv=inv.ravel(); N=np.zeros((len(q),3)); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
    for k in range(3): np.add.at(N,inv[F[:,k]],fn)
    N=N[inv]; N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
    order=np.argsort(-WW,1)[:,:4]; ww=np.take_along_axis(WW,order,1); ww/=ww.sum(1,keepdims=True)
    os.makedirs('raw',exist_ok=True)
    f(V).astype('<f4').tofile(f"raw/{c['id']}.pos");N.astype('<f4').tofile(f"raw/{c['id']}.nor");U.astype('<f4').tofile(f"raw/{c['id']}.uv");order.astype('u1').tofile(f"raw/{c['id']}.si");ww.astype('<f4').tofile(f"raw/{c['id']}.sw");Z.astype('u1').tofile(f"raw/{c['id']}.zone");F.astype('<u4').tofile(f"raw/{c['id']}.idx")
    json.dump(dict(id=c['id'],joints=f(J).round(4).tolist(),knuckles=f(tips).round(4).tolist(),height=float((V[:,1].max()-low)/10)),open(f"raw/{c['id']}.json",'w'))
    atlas.save(f"raw/{c['id']}.webp",quality=82,method=6,alpha_quality=80); return c['id'],len(V),len(F),round(float((V[:,1].max()-low)/10),2),os.path.getsize(f"raw/{c['id']}.webp")//1024
if __name__=='__main__':
    only=sys.argv[1:]
    with Pool(3) as p:
        for r in p.imap_unordered(make,[c for c in CHARS if not only or c['id'] in only]): print(*r)
