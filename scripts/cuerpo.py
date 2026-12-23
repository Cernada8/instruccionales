"""Modela el luchador con kimono (campo de distancias -> malla con huesos) y lo guarda en public/lab/cuerpo-v1.bin.
Uso: python3 scripts/cuerpo.py   (necesita numpy y scikit-image)"""
import json, struct, sys, os
import numpy as np
from skimage.measure import marching_cubes

V = lambda *a: np.array(a, float)
# articulaciones en reposo: de pie, mirando a +z, brazos a 45 grados; L es +x
J = {
 "pelvis": V(0,.95,0), "spine": V(0,1.10,-.005), "chest": V(0,1.27,-.01), "neck": V(0,1.475,-.01), "head": V(0,1.56,.0), "top": V(0,1.76,.01),
}
for s, k in (("L",1),("R",-1)):
    J["sho"+s]=V(.185*k,1.41,-.01); J["elb"+s]=J["sho"+s]+V(.7071*k,-.7071,0)*.285; J["wri"+s]=J["elb"+s]+V(.7071*k,-.7071,0)*.255; J["han"+s]=J["wri"+s]+V(.7071*k,-.7071,0)*.15
    J["hip"+s]=V(.095*k,.92,0); J["kne"+s]=V(.115*k,.50,.005); J["ank"+s]=V(.13*k,.09,-.01); J["toe"+s]=V(.145*k,.035,.155)
BONES=[("pelvis","pelvis","spine"),("spine","spine","chest"),("chest","chest","neck"),("head","neck","top")]
for s in "LR": BONES+= [("uarm"+s,"sho"+s,"elb"+s),("farm"+s,"elb"+s,"wri"+s),("hand"+s,"wri"+s,"han"+s),("thigh"+s,"hip"+s,"kne"+s),("shin"+s,"kne"+s,"ank"+s),("foot"+s,"ank"+s,"toe"+s)]

H=.0165
xs=np.arange(-.86,.861,H); ys=np.arange(-.03,1.83,H); zs=np.arange(-.24,.30,H)
P=np.stack(np.meshgrid(xs,ys,zs,indexing="ij"),-1)

def cone(p,a,b,ra,rb,sq=None):
    """capsula de radio variable; sq aplasta la seccion en z"""
    q=p-a; d=b-a; t=np.clip((q@d)/(d@d),0,1); r=ra+(rb-ra)*t
    w=q-t[...,None]*d
    if sq: w=w*np.array([1/sq[0],1,1/sq[1]])
    return np.linalg.norm(w,axis=-1)-r
def ell(p,c,r):
    q=(p-c)/r; k=np.linalg.norm(q,axis=-1); return (k-1)*min(r)*1.0
def smin(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def body(p):
    # torso con chaqueta
    d=ell(p,V(0,1.31,-.005),V(.185,.20,.125))
    d=smin(d,ell(p,V(0,1.12,0),V(.158,.20,.118)),.07)
    d=smin(d,ell(p,V(0,.95,-.005),V(.175,.145,.130)),.06)
    d=smin(d,cone(p,J["shoL"]*V(.8,1,1),J["shoR"]*V(.8,1,1),.082,.082),.06)
    # trapecio y cuello
    d=smin(d,cone(p,V(0,1.42,-.02),V(0,1.56,.0),.075,.056),.05)
    for s,k in (("L",1),("R",-1)):
        d=smin(d,ell(p,J["sho"+s]+V(.012*k,-.005,0),V(.085,.085,.082)),.045)
        a=cone(p,J["sho"+s],J["elb"+s],.080,.070); a=smin(a,cone(p,J["elb"+s],J["wri"+s]*.90+J["elb"+s]*.10,.070,.066),.03)
        d=smin(d,a,.035)
        # mano: palma y pulgar
        hd=smin(cone(p,J["wri"+s]*.95+J["elb"+s]*.05,J["wri"+s]+V(.7071*k,-.7071,0)*.05,.030,.040),cone(p,J["wri"+s]+V(.7071*k,-.7071,0)*.05,J["han"+s],.040,.024),.02)
        hd=smin(hd,cone(p,J["wri"+s]+V(.03*k,-.03,.012),J["wri"+s]+V(.055*k,-.075,.055),.018,.013),.015)
        d=smin(d,hd,.008)
        l=cone(p,J["hip"+s]+V(0,.0,0),J["kne"+s],.108,.078); l=smin(l,cone(p,J["kne"+s],J["ank"+s]+V(0,.055,0),.078,.066),.04)
        l=smin(l,ell(p,J["kne"+s]*.45+J["ank"+s]*.55+V(0,.09,-.025),V(.055,.11,.055)),.04)
        d=smin(d,l,.03)
        f=smin(cone(p,J["ank"+s]+V(0,.04,0),J["ank"+s]+V(0,-.035,-.012),.040,.042),cone(p,J["ank"+s]+V(0,-.045,-.02),J["toe"+s],.044,.038),.03); f=smin(f,cone(p,J["toe"+s]+V(-.022,.0,-.01),J["toe"+s]+V(.022,.0,-.02),.030,.028),.03)
        d=smin(d,f,.008)
    # cabeza
    h=ell(p,V(0,1.665,.008),V(.074,.100,.092)); h=smin(h,ell(p,V(0,1.605,.035),V(.052,.052,.058)),.035)
    for k in(1,-1): h=smin(h,ell(p,V(.076*k,1.65,-.002),V(.014,.030,.020)),.008)
    h=smin(h,ell(p,V(0,1.635,.098),V(.013,.020,.018)),.012)
    d=smin(d,h,.02)
    # faldon de la chaqueta, por debajo del cinturon
    y=p[...,1]; t=np.clip((1.0-y)/.20,0,1); rx=.172+.035*t; rz=.130+.030*t
    r=np.sqrt((p[...,0]/rx)**2+((p[...,2]+.005)/rz)**2); sk=np.maximum((r-1)*rz, np.maximum(y-1.02,.80-y)); d=smin(d,sk,.012)
    # solapas cruzadas: la misma superficie, un poco mas gruesa dentro de la banda
    def seg(a,b):
        q=p[...,:2]-np.array(a); e=np.array(b)-np.array(a); t=np.clip((q@e)/(e@e),0,1); return np.linalg.norm(q-t[...,None]*e,axis=-1)
    for k in(1,-1):
        w=np.minimum(seg((.062*k,1.50),(.050*k,1.36)),seg((.050*k,1.36),(-.050*k,1.03)))
        band=np.clip((.030-w)/.010,0,1)*np.clip((p[...,2]-.02)/.03,0,1)*np.clip((y-.86)/.03,0,1)
        d=d-.011*band
    return d
def belt(p):
    y=p[...,1]; r=np.sqrt((p[...,0]/.178)**2+((p[...,2]+.003)/.137)**2)
    b=np.maximum(np.abs((r-1)*.137)-.014, np.abs(y-1.015)-.021)-.004
    b=np.minimum(b,ell(p,V(0,1.015,.150),V(.036,.027,.022)))
    for k in(1,-1): b=np.minimum(b,cone(p,V(.012*k,1.01,.152),V(.060*k,.83,.168),.017,.019,(1,.55)))
    return b
db=body(P); dc=belt(P); D=np.minimum(db,dc)
v,f,_,_=marching_cubes(D,0,spacing=(H,H,H)); v+=V(xs[0],ys[0],zs[0]); f=f[:,::-1]
# pegar vertices a la superficie exacta y sacar normales del campo
def field(q): return np.minimum(body(q),belt(q))
def grad(q,e=.004):
    g=np.stack([field(q+V(*(e if i==j else 0 for j in range(3))))-field(q-V(*(e if i==j else 0 for j in range(3)))) for i in range(3)],-1); return g/np.maximum(np.linalg.norm(g,axis=-1,keepdims=True),1e-9)
n=grad(v)
e1=v[f[:,1]]-v[f[:,0]]; e2=v[f[:,2]]-v[f[:,0]]; fn=np.cross(e1,e2)
if np.mean(np.sum(fn*n[f[:,0]],-1))<0: f=f[:,::-1]
isb=(belt(v)<body(v)-.002)
# pesos: distancia a cada hueso, con reglas anatomicas
W=[]
for name,a,b in BONES:
    A,B=J[a],J[b]; q=v-A; d=B-A; t=np.clip((q@d)/(d@d),0,1); dist=np.linalg.norm(q-t[:,None]*d,axis=1)
    if name in("pelvis",): dist=np.minimum(dist,np.linalg.norm(v-V(0,.95,0),axis=1)*.9)*.62
    if name in("spine","chest"): dist*=.60
    side=1 if name.endswith("L") else -1 if name.endswith("R") else 0
    if side: dist=np.where(v[:,0]*side<-.004,dist+.25,dist)
    if name.startswith("thigh"): dist=np.where(v[:,1]>.93,dist+(v[:,1]-.93)*1.4,dist)
    if name.startswith(("uarm","farm","hand")): dist=np.where(np.abs(v[:,0])<.15,dist+(.15-np.abs(v[:,0]))*2,dist)
    W.append(1/np.maximum(dist,.006)**5)
W=np.array(W).T; W/=W.sum(1,keepdims=True)
# el cinturon y el faldon siguen a la pelvis
W[isb]*=.0; W[isb,0]=1
r=np.sqrt((v[:,0]/.19)**2+(v[:,2]/.145)**2)
fald=(np.abs(v[:,0])<.27)*np.clip((v[:,1]-.79)/.02,0,1)*np.clip((1.02-v[:,1])/.04,0,1)*np.clip((r-.80)/.12,0,1)
W[:,0]+=1.1*fald; W/=W.sum(1,keepdims=True)
# suavizar los pesos sobre la malla para que nada se rompa al doblar
from scipy.sparse import coo_matrix, diags
E=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); E=np.concatenate([E,E[:,::-1]])
A=coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),shape=(len(v),len(v))).tocsr(); A.data[:]=1; A=diags(1/np.asarray(A.sum(1)).ravel())@A
keep=isb.copy()
for _ in range(14):
    W2=.5*W+.5*(A@W); W2[keep]=W[keep]; W=W2
idx=np.argsort(-W,1)[:,:4]; w=np.take_along_axis(W,idx,1); w/=w.sum(1,keepdims=True)
wq=np.round(w*255).astype(int); wq[:,0]+=255-wq.sum(1)
print("vertices",len(v),"triangulos",len(f))
assert len(v)<65536
pq=np.round(v/2*32767).astype("<i2"); nq=np.round(n*127).astype("i1")
head=json.dumps({"v":len(v),"i":len(f)*3,"bones":[b[0] for b in BONES],"joints":{k:[round(float(x),4) for x in p] for k,p in J.items()}}).encode(); head+=b" "*((4-len(head)%4)%4)
blob=struct.pack("<I",len(head))+head
def pad(b): return b+b"\0"*((4-len(b)%4)%4)
p4=np.zeros((len(v),4),"<i2"); p4[:,:3]=pq; p4[:,3]=isb*32767
n4=np.zeros((len(v),4),"i1"); n4[:,:3]=nq
blob+=p4.tobytes()+n4.tobytes()+idx.astype("u1").tobytes()+wq.astype("u1").tobytes()+pad(f.astype("<u2").tobytes())
out=os.path.join(os.path.dirname(__file__),"../public/lab"); os.makedirs(out,exist_ok=True)
open(os.path.join(out,"cuerpo-v1.bin"),"wb").write(blob); print("KB",len(blob)//1024)
