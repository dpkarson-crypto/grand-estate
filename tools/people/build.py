from pack import *
from PIL import Image
import sys
BM,BA=load('base.pack'); TM,TA=load('targets.pack'); CAT=json.load(open(A+'catalog.json'))
i16=lambda n:(TA[n+'lo'].astype(np.uint16)|(TA[n+'hi'].astype(np.uint16)<<8)).astype(np.int16)
TX=np.stack([i16('x'),i16('y'),i16('z')],1)
def target(name):
    s,n,k=TM['targets'][name]; return np.cumsum(TA['idx'][s:s+n].astype(np.int64)),np.cumsum(TX[s:s+n].astype(np.int64),0).astype(np.float32)*k
def body(race,gender,age,weight='average',muscle='average',height=0,ideal=.5,extra={}):
    P=BA['positions'].reshape(-1,3).copy()
    def add(name,w):
        if name not in TM['targets']: raise KeyError(name)
        i,d=target(name); np.add.at(P,i,d*w)
    ages={'young':[('young',1)],'mid':[('young',.5),('old',.5)],'old':[('old',1)]}[age]
    for a,w in ages:
        add(f'macrodetails/{race}-{gender}-{a}',w)
        c=f'{gender}-{a}-{muscle}muscle-{weight}weight'
        add(f'macrodetails/universal-{c}',w)
        if height: add(f"macrodetails/height/{c}-{'max' if height>0 else 'min'}height",w*abs(height))
        if ideal: add(f'macrodetails/proportions/{c}-idealproportions',w*ideal)
    for n,w in extra.items(): add(n,w)
    return P
def fit(P,path):
    m,a=load(path); s=[abs(P[v1][i]-P[v2][i])/d for i,(v1,v2,d) in enumerate(m['scale'])]
    r=a['refs'].reshape(-1,3); w=a['weights'].reshape(-1,3); o=a['offsets'].reshape(-1,3)*np.array(s,np.float32)
    return m,a,(P[r]*w[:,:,None]).sum(1)+o,r,w
