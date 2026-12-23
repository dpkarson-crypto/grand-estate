"""Builds public/tex: ground and wall photos from ambientCG (CC0), and drawn sand, shingle, asphalt and leaves."""
import sys,numpy as np
from PIL import Image,ImageDraw,ImageFilter
SRC,OUT=sys.argv[1],sys.argv[2]; rng=np.random.default_rng(7); S=512
def wrapnoise(n,beta,seed):
    r=np.random.default_rng(seed); f=np.fft.fft2(r.normal(size=(n,n))); k=np.hypot(*np.meshgrid(np.fft.fftfreq(n),np.fft.fftfreq(n))); k[0,0]=1; f*=k**(-beta/2); f[0,0]=0; x=np.fft.ifft2(f).real; return x/x.std()
def save(a,n): Image.fromarray(np.uint8(np.clip(a,0,255))).save(f'{OUT}/{n}.webp',quality=84,method=6)
for n in 'grass ground paving plaster wood stone'.split(): Image.open(f'{SRC}/{n}-color.jpg').convert('RGB').save(f'{OUT}/{n}.webp',quality=84,method=6)
g=wrapnoise(S,.3,1); b=wrapnoise(S,2.2,2); yy,xx=np.mgrid[:S,:S]/S
rip=np.sin(2*np.pi*(9*yy+.5*b*.35+.25*np.sin(2*np.pi*xx*2)))
sand=np.array([214,190,150])[None,None]*(1+.035*g+.05*b+.045*rip)[...,None]; spk=rng.random((S,S)); sand[spk>.994]*=.7; sand[spk<.004]*=1.12; save(sand,'sand')
a=wrapnoise(S,.15,3); asp=np.array([112,112,110])[None,None]*(1+.13*a+.05*wrapnoise(S,2,4))[...,None]; st=np.random.default_rng(5).random((S,S)); asp[st>.985]*=1.35; save(asp,'asphalt')
im=np.zeros((S,S,3)); rows=16; h=S//rows
for r in range(rows):
    n=10; off=(r%2)*.5+rng.normal(0,.05); 
    for c in range(n):
        x0=int((c+off)*S/n); w=S//n+1; tone=1+rng.normal(0,.1); xs=np.arange(x0,x0+w)%S
        shade=np.linspace(.72,1.08,h)[:,None,None]; col=np.array([168,164,160])*tone
        im[r*h:(r+1)*h][:,xs]=col*shade; im[r*h:(r+1)*h][:,xs[:2]]*=.55
im[::h]*=.5; im[1::h]*=.65; im*=(1+.07*wrapnoise(S,.8,6))[...,None]; save(im,'shingle')
# Leaves, drawn large and scaled down. Atlas halves: needles | broad leaves / palm frond | grass and shrub.
A=2048; H=A//2; at=Image.new('RGBA',(A,A),(0,0,0,0))
def blade(d,p,ang,l,w,col,bend=0):
    pts=[];pts2=[]
    for i in range(7):
        t=i/6; aa=ang+bend*t; x=p[0]+np.cos(aa)*l*t; y=p[1]+np.sin(aa)*l*t; ww=w*np.sin(np.pi*min(1,.18+t*.82))*.5+.4
        pts.append((x-np.sin(aa)*ww,y+np.cos(aa)*ww)); pts2.append((x+np.sin(aa)*ww,y-np.cos(aa)*ww))
    d.polygon(pts+pts2[::-1],fill=col)
def shade(c,v): return tuple(int(np.clip(x*v,0,255)) for x in c)+(255,)
def tile(fn): t=Image.new('RGBA',(H,H),(0,0,0,0)); fn(ImageDraw.Draw(t),t); return t
def pine(d,t):
    # A drooping spray, stem at the left edge.
    for layer in range(3):
        for k in range(26):
            f=k/25; sx=20+f*(H-150); sy=H/2+np.sin(f*2)*20
            for s in (-1,1):
                L=(1-f*.75)*330*(.7+.3*rng.random())+50; ang=s*(1.05-.45*f)+rng.normal(0,.08); n=int(L/9)
                d.line([(sx,sy),(sx+np.cos(ang)*L,sy+np.sin(ang)*L)],fill=(70,52,34,255),width=5)
                for i in range(n):
                    q=i/n; px,py=sx+np.cos(ang)*L*q,sy+np.sin(ang)*L*q
                    for ss in (-1,1): blade(d,(px,py),ang+ss*(.75+rng.normal(0,.16)),46+rng.random()*26,6,shade((62,98,52),.55+.3*layer*.6+rng.random()*.5))
    d.line([(0,H/2),(H-150,H/2+18)],fill=(82,60,40,255),width=12)
def leaves(d,t):
    n=520
    for i in range(n):
        z=i/n; r=H*.45*np.sqrt(rng.random()); a=rng.random()*6.283; p=(H/2+np.cos(a)*r,H/2+np.sin(a)*r); an=a+rng.normal(0,.9); L=68+rng.random()*42; c=shade((92,128,52),.42+.62*z+rng.normal(0,.09)); blade(d,p,an,L,L*.52,c,rng.normal(0,.3)); d.line([p,(p[0]+np.cos(an)*L*.85,p[1]+np.sin(an)*L*.85)],fill=shade((132,160,84),.5+.55*z),width=2)
def palm(d,t):
    for layer in range(2):
        for k in range(120):
            f=k/119; x=10+f*(H-60); y=H/2
            for s in (-1,1):
                L=(np.sin(np.pi*min(1,.12+f*.86))**.6)*400*(.9+.15*rng.random()); blade(d,(x,y),s*(1.05-.55*f)+rng.normal(0,.05),L,17,shade((104,140,58),.6+.25*layer+rng.random()*.35),-s*.25)
    d.polygon([(0,H/2-9),(H-40,H/2-2),(H-40,H/2+2),(0,H/2+9)],fill=(156,160,92,255))
def tuft(d,t):
    for k in range(230): z=k/230; blade(d,(H/2+rng.normal(0,110),H-4),-np.pi/2+rng.normal(0,.3),H*(.45+.5*rng.random()),19,shade((108,142,62),.5+.6*z+rng.normal(0,.08)),rng.normal(0,.55))
for i,f in enumerate((pine,leaves,palm,tuft)): at.paste(tile(f),((i%2)*H,(i//2)*H))
at=at.resize((1024,1024),Image.LANCZOS); v=np.asarray(at).astype(float); 
# Colour under the clear parts, so edges do not turn dark in the distance.
for (y,x) in ((0,0),(0,512),(512,0),(512,512)):
    q=v[y:y+512,x:x+512]; m=q[...,3]>200; mean=q[m][:,:3].mean(0); al=q[...,3:]/255; q[...,:3]=np.where(q[...,3:]>8,q[...,:3],mean)
im=Image.fromarray(np.uint8(v)); im.save(f'{OUT}/leaves.webp',quality=86,method=6,exact=True)

hd=Image.new('RGB',(1024,1024),(26,38,14)); d=ImageDraw.Draw(hd); r2=np.random.default_rng(9)
for i in range(5200):
    z=i/5200; x,y=r2.random(2)*1024; an=r2.random()*6.283; L=34+r2.random()*22; c=shade((92,122,52),.3+.85*z+r2.normal(0,.1))[:3]
    for ox in (-1024,0,1024):
        for oy in (-1024,0,1024):
            if -60<x+ox<1084 and -60<y+oy<1084: blade(d,(x+ox,y+oy),an,L,L*.5,c)
hd.resize((512,512),Image.LANCZOS).save(f'{OUT}/hedge.webp',quality=84,method=6)
