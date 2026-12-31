#!/usr/bin/env python3
"""Generator aset Musang Online (logo, maskot, banner, social preview,
screenshot, demo GIF, favicon, ikon PWA).

Satu sumber geometri vektor dipakai untuk SVG maupun render PNG
(Pillow, supersampling), jadi keduanya selalu identik. Deterministik:
tidak ada acak, semua data demo fiktif (example.com).

Jalankan ulang setelah mengubah maskot/palet:
    python3 packages/brand/scripts/buat-aset-oss.py          # semua aset
    python3 packages/brand/scripts/buat-aset-oss.py --ikon   # favicon + ikon PWA saja
    bun run brand:assets                                     # sama dengan baris pertama

Palet dibaca dari packages/brand/tokens.css (satu sumber token desain);
file ini terisolasi di packages/brand karena Pillow (render PNG/GIF)
tidak punya padanan setara di Bun tanpa dependensi gambar tambahan.

Butuh: Python 3 + Pillow, font Noto Sans (fallback DejaVu Sans).
"""
import math
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

BRAND = Path(__file__).resolve().parent.parent
ROOT = BRAND.parent.parent
ASSETS = BRAND / "assets"
STATIC = ROOT / "apps" / "server" / "static"

# ---------- Geometri maskot (satu sumber: SVG + PNG) ----------
# Palet "penjaga malam": hijau malam pekat, karamel hangat, topeng cokelat
# tua, krem, mata amber menyala, aksen teal kuota.
# Shared geometry: shapes = dicts; renderer flattens beziers for Pillow, emitter writes SVG.
import math

# Palette — dibaca dari tokens.css agar tidak ada sumber warna kedua.
_TOKENS = dict(
    re.findall(r"(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})", (BRAND / "tokens.css").read_text())
)
def _token(name):
    return _TOKENS[name].upper()
INK=_token("--brand-ink"); INK2=_token("--brand-ink-2")
TEAL=_token("--brand-teal"); TEAL_D=_token("--brand-teal-dark")
FUR=_token("--brand-fur"); FUR_L=_token("--brand-fur-light"); FUR_D=_token("--brand-fur-dark")
MASK=_token("--brand-mask"); DARK=_token("--brand-dark")
CREAM=_token("--brand-cream"); CREAM_D=_token("--brand-cream-dark")
AMBER=_token("--brand-amber"); AMBER_D=_token("--brand-amber-dark")
PINK=_token("--brand-pink"); BLUSH=_token("--brand-blush"); WHITE=_token("--brand-white")

def P(d, fill=None, stroke=None, sw=0, opacity=1, cap="round", dash=None):
    return dict(kind="path", d=d, fill=fill, stroke=stroke, sw=sw, opacity=opacity, cap=cap, dash=dash)
def E(cx,cy,rx,ry,fill=None,stroke=None,sw=0,opacity=1,rot=0):
    return dict(kind="ellipse",cx=cx,cy=cy,rx=rx,ry=ry,fill=fill,stroke=stroke,sw=sw,opacity=opacity,rot=rot)
def C(cx,cy,r,**kw): return E(cx,cy,r,r,**kw)

def parse(d):
    import re as _re
    toks=_re.findall(r"[MLCQZA]|-?\d*\.?\d+", d); segs=[]; i=0; cur=None
    while i<len(toks):
        t=toks[i]
        if t in "MLCQZA":
            cmd=t; i+=1
            if cmd=="Z": segs.append(("Z",)); continue
            n={"M":2,"L":2,"C":6,"Q":4,"A":7}[cmd]
            while i<len(toks) and toks[i] not in "MLCQZA":
                vals=[float(x) for x in toks[i:i+n]]; i+=n
                segs.append((cmd,vals))
                if cmd=="M": cmd="L"
        else: i+=1
    return segs

def flatten(d, steps=28):
    pts=[]; cur=(0,0); start=(0,0)
    for seg in parse(d):
        cmd=seg[0]
        if cmd=="Z":
            pts.append(start); cur=start; continue
        v=seg[1]
        if cmd=="M": cur=(v[0],v[1]); start=cur; pts.append(cur)
        elif cmd=="L": cur=(v[0],v[1]); pts.append(cur)
        elif cmd=="Q":
            p0=cur; p1=(v[0],v[1]); p2=(v[2],v[3])
            for k in range(1,steps+1):
                t=k/steps; mt=1-t
                pts.append((mt*mt*p0[0]+2*mt*t*p1[0]+t*t*p2[0], mt*mt*p0[1]+2*mt*t*p1[1]+t*t*p2[1]))
            cur=p2
        elif cmd=="C":
            p0=cur; p1=(v[0],v[1]); p2=(v[2],v[3]); p3=(v[4],v[5])
            for k in range(1,steps+1):
                t=k/steps; mt=1-t
                pts.append((mt**3*p0[0]+3*mt*mt*t*p1[0]+3*mt*t*t*p2[0]+t**3*p3[0],
                            mt**3*p0[1]+3*mt*mt*t*p1[1]+3*mt*t*t*p2[1]+t**3*p3[1]))
            cur=p3
        elif cmd=="A":
            r=v[0]; large,sweep=int(v[3]),int(v[4]); p2=(v[5],v[6]); p0=cur
            mx,my=(p0[0]+p2[0])/2,(p0[1]+p2[1])/2
            dx,dy=(p2[0]-p0[0])/2,(p2[1]-p0[1])/2
            d2=dx*dx+dy*dy; h=math.sqrt(max(0,r*r-d2))
            sign=1 if large!=sweep else -1
            cx,cy=mx+sign*h*(-dy)/math.sqrt(d2), my+sign*h*(dx)/math.sqrt(d2)
            a0=math.atan2(p0[1]-cy,p0[0]-cx); a1=math.atan2(p2[1]-cy,p2[0]-cx)
            if sweep and a1<a0: a1+=2*math.pi
            if not sweep and a1>a0: a1-=2*math.pi
            steps_a=max(8,int(abs(a1-a0)/0.08))
            for k in range(1,steps_a+1):
                a=a0+(a1-a0)*k/steps_a
                pts.append((cx+r*math.cos(a),cy+r*math.sin(a)))
            cur=p2
    return pts

def xform(shapes, s=1, tx=0, ty=0, cx=256, cy=256):
    out=[]
    for sh in shapes:
        sh=dict(sh)
        if sh["kind"]=="path":
            segs=[]
            for seg in parse(sh["d"]):
                if seg[0]=="Z": segs.append("Z")
                else:
                    vals=[]
                    for j in range(0,len(seg[1]),2):
                        x,y=seg[1][j],seg[1][j+1]
                        vals += [cx+(x-cx)*s+tx, cy+(y-cy)*s+ty]
                    segs.append(seg[0]+" "+" ".join(f"{v:.1f}" for v in vals))
            sh["d"]=" ".join(segs); sh["sw"]=sh["sw"]*s
        else:
            sh["cx"]=cx+(sh["cx"]-cx)*s+tx; sh["cy"]=cy+(sh["cy"]-cy)*s+ty
            sh["rx"]*=s; sh["ry"]*=s; sh["sw"]=sh["sw"]*s
        out.append(sh)
    return out

def mirror(shapes, cx=256):
    out=[]
    for sh in shapes:
        sh=dict(sh)
        if sh["kind"]=="path":
            segs=[]
            for seg in parse(sh["d"]):
                if seg[0]=="Z": segs.append("Z")
                else:
                    vals=[]
                    for j in range(0,len(seg[1]),2):
                        vals += [2*cx-seg[1][j], seg[1][j+1]]
                    segs.append(seg[0]+" "+" ".join(f"{v:.1f}" for v in vals))
            sh["d"]=" ".join(segs)
        else:
            sh["cx"]=2*cx-sh["cx"]; sh["rot"]=-sh.get("rot",0)
        out.append(sh)
    return out

# ---------- HEAD (512 box, centre 256) ----------
def ear():
    outer=P("M108 224 C88 166 94 104 128 66 C142 50 164 52 176 70 C198 104 208 146 204 186 C176 212 140 228 108 224 Z", fill=MASK)
    rim=P("M120 206 C104 158 108 112 136 80", stroke=CREAM, sw=8, opacity=.85)
    inner=P("M134 194 C126 154 132 116 152 90 C166 118 174 148 174 174 C160 190 146 198 134 194 Z", fill="#D99A86")
    inner2=P("M144 182 C140 152 144 126 154 106 C162 128 167 150 166 168 C159 180 151 186 144 182 Z", fill="#C97B66")
    return [outer, rim, inner, inner2]

def eye(cx):
    return [
        E(cx,254,41,37,fill=WHITE),
        C(cx,256,30,fill=AMBER),
        C(cx,256,30,fill=None,stroke=AMBER_D,sw=5),
        C(cx,257,15.5,fill=DARK),
        C(cx-11,243,9,fill="#FFFFFF"),
        C(cx+11,266,4.5,fill="#FFFFFF",opacity=.95),
        # upper lid
        P(f"M{cx-42} 248 C{cx-30} 218 {cx+30} 218 {cx+42} 248", stroke=DARK, sw=9),
    ]

def head(blink=False):
    s=[]
    s+=ear(); s+=mirror(ear())
    # head blob with cheek tufts
    s.append(P("M256 100 C340 100 404 152 417 232 C427 294 404 356 350 390 C322 408 290 418 256 418 "
               "C222 418 190 408 162 390 C108 356 85 294 95 232 C108 152 172 100 256 100 Z", fill=FUR))
    # forehead highlight + side shade
    s.append(E(256,150,104,44,fill=FUR_L,opacity=.55))
    s.append(E(122,300,30,74,fill=FUR_D,opacity=.35,rot=14))
    s.append(E(390,300,30,74,fill=FUR_D,opacity=.35,rot=-14))
    # forehead blaze (pale civet marking, subtle)
    # mask
    s.append(P("M90 256 C98 202 140 170 192 175 C224 178 240 196 256 196 C272 196 288 178 320 175 "
               "C372 170 414 202 422 256 C414 304 378 330 338 334 C306 337 282 322 256 322 "
               "C230 322 206 337 174 334 C134 330 98 304 90 256 Z", fill=MASK))
    # mask sheen
    s.append(P("M120 232 C140 198 176 186 208 190", stroke="#5A3A1E", sw=10, opacity=.8))
    s.append(P("M392 232 C372 198 336 186 304 190", stroke="#5A3A1E", sw=10, opacity=.8))
    # cream brow spots
    # muzzle
    s.append(P("M256 296 C288 296 314 312 326 336 C340 364 330 398 300 412 C283 420 267 414 256 404 "
               "C245 414 229 420 212 412 C182 398 172 364 186 336 C198 312 224 296 256 296 Z", fill=CREAM))
    s.append(E(256,398,34,16,fill=CREAM_D,opacity=.6))
    # nose
    s.append(P("M228 334 C228 322 240 315 256 315 C272 315 284 322 284 334 C284 350 270 362 256 362 "
               "C242 362 228 350 228 334 Z", fill=DARK))
    s.append(E(244,330,9,5,fill="#FFFFFF",opacity=.55,rot=-18))
    # mouth: small w
    s.append(P("M256 362 L256 376 M256 376 C248 388 232 390 224 380 M256 376 C264 388 280 390 288 380",
               stroke=MASK, sw=7))
    # whiskers
    for d in ["M198 350 C168 345 144 338 128 328","M200 370 C174 372 152 376 136 382"]:
        s.append(P(d, stroke=CREAM, sw=5, opacity=.75))
        s+=mirror([P(d, stroke=CREAM, sw=5, opacity=.75)])
    # blush
    s.append(E(138,356,25,12,fill=BLUSH,opacity=.55,rot=-8))
    s.append(E(374,356,25,12,fill=BLUSH,opacity=.55,rot=8))
    if blink:
        for cx in (182,330):
            s.append(P(f"M{cx-34} 252 C{cx-14} 268 {cx+14} 268 {cx+34} 252", stroke=AMBER, sw=11))
    else:
        s+=eye(182); s+=eye(330)
    return s

def arc_path(cx,cy,r,a0,a1):
    # degrees, 0=east, clockwise (screen)
    x0,y0=cx+r*math.cos(math.radians(a0)), cy+r*math.sin(math.radians(a0))
    x1,y1=cx+r*math.cos(math.radians(a1)), cy+r*math.sin(math.radians(a1))
    large=1 if (a1-a0)%360>180 else 0
    return f"M{x0:.1f} {y0:.1f} A{r} {r} 0 {large} 1 {x1:.1f} {y1:.1f}"

def logo(simple=False, maskable=False):
    s=[dict(kind="tile", full=maskable)]
    # stars
    if not simple:
        for (x,y,r) in [(70,96,6),(96,420,5),(442,120,5),(428,404,7),(382,64,4)]:
            s.append(C(x,y,r,fill="#A7F3EA",opacity=.9))
    # quota halo arc: from -210..30 (gap top-right), amber end dot
    R=186 if maskable else 224
    s.append(P(arc_path(256,252,R,148,392), stroke=TEAL, sw=24 if simple else 17, opacity=.95))
    ex,ey=256+R*math.cos(math.radians(32)),252+R*math.sin(math.radians(32))
    s.append(C(ex,ey,14,fill=AMBER))
    s+=xform(head(), s=0.76 if maskable else (0.97 if simple else 0.95), ty=16 if maskable else 24)
    return s

def mascot(wave=0.0, blink=False):
    s=[]
    # tail behind, right side curling up, cream tip clear of the paw
    tail="M352 458 C440 452 482 384 462 302 C450 252 414 222 378 230"
    s.append(P(tail, stroke=FUR_D, sw=48))
    s.append(P(tail, stroke=MASK, sw=48, dash=(16,56), opacity=.8, cap="butt"))
    s.append(C(378,230,23,fill=CREAM))
    # feet
    s.append(E(172,484,54,22,fill=MASK)); s.append(E(340,484,54,22,fill=MASK))
    for fx in (172,340):
        for dx in (-20,0,20):
            s.append(P(f"M{fx+dx} 478 L{fx+dx} 490", stroke=CREAM, sw=5, opacity=.55))
    # body pear
    s.append(P("M256 288 C330 288 380 342 388 408 C394 460 352 490 256 490 C160 490 118 460 124 408 "
               "C132 342 182 288 256 288 Z", fill=FUR))
    s.append(E(142,418,24,56,fill=FUR_D,opacity=.3,rot=10))
    s.append(E(370,418,24,56,fill=FUR_D,opacity=.3,rot=-10))
    # belly
    s.append(E(256,422,80,60,fill=CREAM))
    # left arm resting on belly edge
    s.append(P("M146 350 C116 378 106 410 116 438", stroke=FUR_D, sw=42))
    s.append(C(120,446,26,fill=MASK))
    # right arm waving, paw high and clear of tail tip
    px,py=430+wave*24,168-abs(wave)*10
    s.append(P(f"M364 342 C402 306 420 244 {px} {py+20}", stroke=FUR_D, sw=42))
    s.append(C(px,py,28,fill=MASK))
    for dx in (-15,0,15):
        s.append(P(f"M{px+dx} {py-22} L{px+dx} {py-11}", stroke=CREAM, sw=5, opacity=.6))
    # quota ring badge on belly (smaller, gauge-like)
    s.append(C(256,424,44,fill="#0C3B34"))
    s.append(C(256,424,44,fill=None,stroke="#14524A",sw=3))
    s.append(P(arc_path(256,424,32,0,359.9), stroke="#1E5A50", sw=11))
    s.append(P(arc_path(256,424,32,-90,-90+259), stroke=AMBER, sw=11))
    s.append(C(256,424,7.5,fill=CREAM))
    # scarf
    s.append(P("M170 302 C212 332 300 332 342 302 C348 328 334 350 304 360 C270 370 242 370 208 360 "
               "C178 350 164 328 170 302 Z", fill=TEAL_D))
    s.append(P("M188 318 C232 342 280 342 324 318", stroke=TEAL, sw=8, opacity=.8))
    # scarf tail hanging at left, clear of badge
    s.append(P("M176 350 L208 356 L200 420 C188 430 174 428 168 416 Z", fill=TEAL_D))
    s.append(P("M173 392 L203 398", stroke=AMBER, sw=9))
    s.append(P("M171 412 L201 418", stroke=TEAL, sw=9))
    # crescent pin
    s.append(C(312,339,17,fill=AMBER))
    s.append(C(320,333,14,fill=TEAL_D))
    # head on top, ears inside canvas
    s+=xform(head(blink=blink), s=0.72, ty=-58)
    return s


def hexrgb(h):
    h=h.lstrip("#"); return tuple(int(h[i:i+2],16) for i in (0,2,4))

def draw_shapes(img, shapes, scale, ox=0, oy=0):
    # img RGBA at supersampled size; scale = px per unit
    for sh in shapes:
        if sh["kind"]=="tile":
            # gradient rounded tile 512
            S=int(512*scale); tile=Image.new("RGBA",(S,S),(0,0,0,0))
            px=tile.load()
            top,bottom=hexrgb("#0E4A41"),hexrgb("#05211D")
            for y in range(S):
                for x in range(0,S,4):
                    t=(x+y)/(2*S); c=tuple(int(top[i]+(bottom[i]-top[i])*t) for i in range(3))+(255,)
                    for dx in range(4):
                        if x+dx<S: px[x+dx,y]=c
            mask=Image.new("L",(S,S),255 if sh.get("full") else 0)
            if not sh.get("full"): ImageDraw.Draw(mask).rounded_rectangle([0,0,S-1,S-1],radius=int(118*scale),fill=255)
            tile.putalpha(mask); img.alpha_composite(tile,(int(ox),int(oy))); continue
        layer=Image.new("RGBA",img.size,(0,0,0,0)); d=ImageDraw.Draw(layer)
        def pt(x,y): return (ox+x*scale, oy+y*scale)
        if sh["kind"]=="ellipse":
            cx,cy=pt(sh["cx"],sh["cy"]); rx,ry=sh["rx"]*scale,sh["ry"]*scale
            if sh.get("rot"):
                pts=[(cx+rx*math.cos(math.radians(a))*math.cos(math.radians(sh["rot"]))-ry*math.sin(math.radians(a))*math.sin(math.radians(sh["rot"])),
                      cy+rx*math.cos(math.radians(a))*math.sin(math.radians(sh["rot"]))+ry*math.sin(math.radians(a))*math.cos(math.radians(sh["rot"]))) for a in range(0,360,4)]
                if sh["fill"]: d.polygon(pts,fill=hexrgb(sh["fill"])+(255,))
                if sh["stroke"]: d.line(pts+[pts[0]],fill=hexrgb(sh["stroke"])+(255,),width=max(1,int(sh["sw"]*scale)),joint="curve")
            else:
                box=[cx-rx,cy-ry,cx+rx,cy+ry]
                if sh["fill"]: d.ellipse(box,fill=hexrgb(sh["fill"])+(255,))
                if sh["stroke"]: d.ellipse(box,outline=hexrgb(sh["stroke"])+(255,),width=max(1,int(sh["sw"]*scale)))
        else:
            pts=[pt(x,y) for x,y in flatten(sh["d"])]
            closed=sh["d"].strip().endswith("Z")
            if sh["fill"] and closed: d.polygon(pts,fill=hexrgb(sh["fill"])+(255,))
            if sh["stroke"]:
                w=max(1,int(sh["sw"]*scale)); col=hexrgb(sh["stroke"])+(255,)
                if sh.get("dash"):
                    # walk polyline with dash pattern (units)
                    on,off=sh["dash"]; dist=0; phase=0
                    for a,b in zip(pts,pts[1:]):
                        seg=math.hypot(b[0]-a[0],b[1]-a[1])/scale; t=0
                        while t<seg:
                            cyc=(dist+t)%(on+off); step=min(seg-t,(on-cyc) if cyc<on else (on+off-cyc))
                            if cyc<on:
                                p1=(a[0]+(b[0]-a[0])*t/seg,a[1]+(b[1]-a[1])*t/seg)
                                p2=(a[0]+(b[0]-a[0])*(t+step)/seg,a[1]+(b[1]-a[1])*(t+step)/seg)
                                d.line([p1,p2],fill=col,width=w)
                                if sh.get("cap")!="butt": d.ellipse([p1[0]-w/2,p1[1]-w/2,p1[0]+w/2,p1[1]+w/2],fill=col)
                            t+=step
                        dist+=seg
                else:
                    d.line(pts,fill=col,width=w,joint="curve")
                    for p in (pts[0],pts[-1]):
                        d.ellipse([p[0]-w/2,p[1]-w/2,p[0]+w/2,p[1]+w/2],fill=col)
        if sh.get("opacity",1)<1:
            a=layer.split()[3].point(lambda v:int(v*sh["opacity"])); layer.putalpha(a)
        img.alpha_composite(layer)

def render(shapes, size, bg=None, pad=0):
    SS=3; S=(size+2*pad)*SS
    img=Image.new("RGBA",(S,S),hexrgb(bg)+(255,) if bg else (0,0,0,0))
    draw_shapes(img,shapes,SS*size/512,pad*SS,pad*SS)
    return img.resize((size+2*pad,size+2*pad),Image.LANCZOS)



_FONT_CANDIDATES = {
    "black": ["/usr/share/fonts/truetype/noto/NotoSans-ExtraBold.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"],
    "bold": ["/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
             "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"],
    "regular": ["/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"],
    "medium": ["/usr/share/fonts/truetype/noto/NotoSans-Medium.ttf",
               "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"],
}
def _font_path(kind):
    for p in _FONT_CANDIDATES[kind]:
        if Path(p).exists():
            return p
    raise FileNotFoundError(f"font {kind} tidak ditemukan: {_FONT_CANDIDATES[kind]}")
FB, FBD, FR, FM = (_font_path(k) for k in ("black", "bold", "regular", "medium"))
def font(p, s):
    return ImageFont.truetype(p, s)

STARS=[(60,70,3),(150,180,2),(90,330,2.5),(300,60,2),(520,90,3),(700,50,2),(880,120,2.5),
       (1050,60,2),(1240,90,3),(1420,60,2),(1520,180,2.5),(640,160,2),(1180,200,2),(420,120,2)]

def bg(w,h):
    small=Image.new("RGB",(128,128)); px=small.load()
    top,bottom=hexrgb("#0D463D"),hexrgb("#041A17")
    for y in range(128):
        for x in range(128):
            t=(x*0.6+y)/ (128*1.6)
            px[x,y]=tuple(int(top[i]+(bottom[i]-top[i])*t) for i in range(3))
    img=small.resize((w,h),Image.BILINEAR).convert("RGBA")
    # soft teal glow top-right, amber glow bottom-left
    for (cx,cy,r,col,a) in [(w*0.86,h*0.1,w*0.42,(45,212,191),46),(w*0.08,h*1.02,w*0.36,(255,176,32),30)]:
        glow=Image.new("RGBA",(w,h),(0,0,0,0)); gd=ImageDraw.Draw(glow)
        gd.ellipse([cx-r,cy-r,cx+r,cy+r],fill=col+(a,))
        img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(90)))
    d=ImageDraw.Draw(img)
    for x,y,r in STARS:
        sx,sy=x/1600*w,y/500*h
        d.ellipse([sx-r,sy-r,sx+r,sy+r],fill=(167,243,234,200))
    return img

def crescent(d,cx,cy,r,fill=(255,176,32,255),bgc=None):
    d.ellipse([cx-r,cy-r,cx+r,cy+r],fill=fill)
    if bgc: d.ellipse([cx-r*0.25,cy-r*1.05,cx+r*1.25,cy+r*0.75],fill=bgc)

def chips(img,x,y,labels,fs=27):
    d=ImageDraw.Draw(img); f=font(FBD,fs)
    for lab in labels:
        tw=d.textlength(lab,font=f); w=tw+44; h=fs+26
        d.rounded_rectangle([x,y,x+w,y+h],radius=h//2,fill=(16,84,74,235),outline=(45,212,191,120),width=2)
        d.text((x+22,y+11),lab,font=f,fill=(204,251,241,255)); x+=w+18
    return x

def paste_mascot(img,x,y,size,wave=0.0,blink=False,shadow=True):
    if shadow:
        sh=Image.new("RGBA",img.size,(0,0,0,0)); sd=ImageDraw.Draw(sh)
        sd.ellipse([x+size*0.14,y+size*0.92,x+size*0.86,y+size*1.0],fill=(0,0,0,110))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)))
    img.alpha_composite(render(mascot(wave=wave,blink=blink),size),(x,y))

def banner():
    img=bg(1600,500); d=ImageDraw.Draw(img)
    # radar rings behind mascot
    for r in (170,250,330):
        d.ellipse([1300-r,255-r,1300+r,255+r],outline=(45,212,191,55),width=2)
    paste_mascot(img,1052,18,472)
    img.alpha_composite(render(logo(),150),(72,64))
    d=ImageDraw.Draw(img)
    d.text((248,72),"Musang Online",font=font(FB,92),fill=(255,249,238,255))
    d.text((76,238),"Muse you musti liat, Muse watcher",font=font(FBD,40),fill=(255,196,64,255))
    d.text((76,296),"Multi-account Muse quota watch — weekly usage, extra tokens,",font=font(FR,31),fill=(214,240,234,255))
    d.text((76,338),"reset countdowns & mutual alerts. No passwords stored.",font=font(FR,31),fill=(214,240,234,255))
    chips(img,76,402,["Self-hostable","Mobile-first PWA","Open source"])
    return img

def social():
    img=bg(1280,640); d=ImageDraw.Draw(img)
    for r in (200,290,380):
        d.ellipse([1080-r,330-r,1080+r,330+r],outline=(45,212,191,50),width=2)
    paste_mascot(img,838,140,452)
    img.alpha_composite(render(logo(),190),(84,84))
    d=ImageDraw.Draw(img)
    d.text((84,312),"Musang Online",font=font(FB,84),fill=(255,249,238,255))
    d.text((88,414),"Muse you musti liat, Muse watcher",font=font(FBD,36),fill=(255,196,64,255))
    d.text((88,466),"Self-hosted quota watch for all your",font=font(FR,31),fill=(214,240,234,255))
    d.text((88,506),"Meta Muse accounts.",font=font(FR,31),fill=(214,240,234,255))
    chips(img,88,562,["Open source","Mobile-first"],fs=24)
    return img

ACCOUNTS=[("Alice — Work","alice@example.com",72,"Resets in 3d 4h",(45,212,191)),
          ("Bob — Personal","bob@example.com",34,"Resets in 2h 14m",(255,176,32)),
          ("Carol — Team","carol@example.com",9,"Resets tomorrow",(248,113,113)),
          ("Dave — Lab","dave@example.com",58,"Resets in 5d 1h",(94,234,212))]

def phone(w=460,h=1030,animate=1.0,alert=False):
    img=Image.new("RGBA",(w,h),(0,0,0,0)); d=ImageDraw.Draw(img)
    d.rounded_rectangle([0,0,w-1,h-1],radius=52,fill=(10,26,24,255),outline=(70,110,102,255),width=3)
    d.rounded_rectangle([14,14,w-15,h-15],radius=42,fill=(250,250,247,255))
    # header
    hdr=Image.new("RGBA",(w,h),(0,0,0,0)); hd=ImageDraw.Draw(hdr)
    hd.rounded_rectangle([14,14,w-15,196],radius=42,fill=hexrgb("#0B3B34")+(255,))
    hd.rectangle([14,120,w-15,196],fill=hexrgb("#0B3B34")+(255,))
    img.alpha_composite(hdr); d=ImageDraw.Draw(img)
    img.alpha_composite(render(logo(simple=True),64),(38,44)); d=ImageDraw.Draw(img)
    d.text((118,50),"Musang Online",font=font(FB,33),fill=(255,249,238,255))
    d.text((118,94),"4 akun terpantau · semua aman",font=font(FR,21),fill=(167,243,234,255))
    d.text((38,146),"Kuota mingguan",font=font(FBD,23),fill=(204,251,241,255))
    d.text((w-118,146),"72%",font=font(FB,23),fill=(255,196,64,255))
    y=222
    for name,email,pct,reset,col in ACCOUNTS:
        d.rounded_rectangle([34,y,w-34,y+148],radius=26,fill=(255,255,255,255),outline=(226,232,228,255),width=2)
        d.ellipse([56,y+24,56+52,y+76],fill=col+(255,))
        d.text((56+26,y+50),name[0],font=font(FB,26),fill=(7,35,31,255),anchor="mm")
        d.text((126,y+22),name,font=font(FBD,25),fill=(24,36,34,255))
        d.text((126,y+56),email,font=font(FR,20),fill=(100,116,112,255))
        d.text((w-58,y+22),f"{pct}%",font=font(FB,27),fill=(24,36,34,255),anchor="ra")
        d.rounded_rectangle([56,y+96,w-56,y+112],radius=8,fill=(231,238,235,255))
        bw=(w-112)*pct/100*animate
        if bw>18: d.rounded_rectangle([56,y+96,56+bw,y+112],radius=min(8,int(bw/2)),fill=col+(255,))
        d.text((56,y+120),reset,font=font(FM,19),fill=(100,116,112,255))
        y+=166
    if alert:
        d.rounded_rectangle([34,y+2,w-34,y+92],radius=24,fill=(255,247,230,255),outline=(255,176,32,255),width=2)
        d.text((58,y+18),"Carol hampir habis (9%)",font=font(FBD,22),fill=(146,90,0,255))
        d.text((58,y+50),"Reset besok — santai dulu.",font=font(FR,20),fill=(146,90,0,255))
    return img

def screenshot():
    img=bg(1600,1100); d=ImageDraw.Draw(img)
    for r in (260,380,500):
        d.ellipse([420-r,560-r,420+r,560+r],outline=(45,212,191,45),width=2)
    img.alpha_composite(phone(alert=True).resize((440,986),Image.LANCZOS),(200,57))
    d=ImageDraw.Draw(img)
    d.text((800,150),"Semua akun Muse,",font=font(FB,66),fill=(255,249,238,255))
    d.text((800,228),"satu layar tenang.",font=font(FB,66),fill=(255,249,238,255))
    d.text((802,322),"Musang berjaga semalaman: kuota mingguan,",font=font(FR,31),fill=(214,240,234,255))
    d.text((802,364),"token tambahan, hitung mundur reset, dan",font=font(FR,31),fill=(214,240,234,255))
    d.text((802,406),"peringatan saling jaga antar-akun.",font=font(FR,31),fill=(214,240,234,255))
    feats=["Tanpa password / cookie Muse","Login tiap akun satu per satu","Self-hosted: Docker, Cloudflare, Vercel"]
    y=486
    for f in feats:
        d.ellipse([802,y+6,802+26,y+32],fill=(45,212,191,255))
        d.line([808,y+19,813,y+25,822,y+13],fill=(7,35,31,255),width=4,joint="curve")
        d.text((846,y),f,font=font(FM,28),fill=(235,250,246,255)); y+=58
    paste_mascot(img,1196,686,372)
    chips(img,802,676,["Mobile-first PWA","Open source"],fs=25)
    return img

def gif_frame(t):
    # t 0..1 loop: bars grow, mascot waves, blink near end
    img=bg(880,550); d=ImageDraw.Draw(img)
    ease=1-(1-min(t*1.6,1))**3
    ph=phone(animate=ease,alert=t>0.55)
    ph=ph.resize((242,543),Image.LANCZOS)
    img.alpha_composite(ph,(56,4))
    d=ImageDraw.Draw(img)
    d.text((370,86),"Musang Online",font=font(FB,54),fill=(255,249,238,255))
    d.text((372,152),"Muse you musti liat,",font=font(FBD,30),fill=(255,196,64,255))
    d.text((372,192),"Muse watcher",font=font(FBD,30),fill=(255,196,64,255))
    d.text((372,248),"Kuota semua akun Muse",font=font(FR,25),fill=(214,240,234,255))
    d.text((372,284),"terpantau, semalaman.",font=font(FR,25),fill=(214,240,234,255))
    wave=math.sin(t*math.pi*4)
    paste_mascot(img,596,262,262,wave=wave,blink=(0.82<t<0.92))
    chips(img,372,352,["Open source"],fs=22)
    return img


# ---------- SVG emitter (geometri yang sama dengan render PNG) ----------
def _attr_list(sh):
    a = [f'fill="{sh["fill"]}"' if sh.get("fill") else 'fill="none"']
    if sh.get("stroke"):
        a.append(f'stroke="{sh["stroke"]}"')
        a.append(f'stroke-width="{sh["sw"]:.1f}"')
        a.append(f'stroke-linecap="{sh.get("cap", "round")}"')
        a.append('stroke-linejoin="round"')
        if sh.get("dash"):
            a.append(f'stroke-dasharray="{sh["dash"][0]} {sh["dash"][1]}"')
    if sh.get("opacity", 1) < 1:
        a.append(f'opacity="{sh["opacity"]}"')
    return a

def _element(tag, attrs, indent="\t"):
    """Satu baris bila muat 100 kolom, selain itu atribut per baris (gaya Biome)."""
    one = f"{indent}<{tag} " + " ".join(attrs) + " />"
    if len(one) <= 100:
        return [one]
    lines = [f"{indent}<{tag}"]
    lines += [f"{indent}\t{a}" for a in attrs]
    lines.append(f"{indent}/>")
    return lines

def _wrap_text(text, width=96):
    lines, cur = [], ""
    for word in text.split():
        if cur and len(cur) + 1 + len(word) > width:
            lines.append(cur)
            cur = word
        else:
            cur = f"{cur} {word}".strip()
    if cur:
        lines.append(cur)
    return lines

def to_svg(shapes, title, desc):
    lines = [
        "<svg",
        '\txmlns="http://www.w3.org/2000/svg"',
        '\tviewBox="0 0 512 512"',
        '\trole="img"',
        '\taria-labelledby="title desc"',
        ">",
        f'\t<title id="title">{title}</title>',
        '\t<desc id="desc">',
    ]
    lines += [f"\t\t{t}" for t in _wrap_text(desc)]
    lines += [
        "\t</desc>",
        "\t<defs>",
        '\t\t<linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">',
        '\t\t\t<stop offset="0" stop-color="#0e4a41" />',
        '\t\t\t<stop offset="1" stop-color="#05211d" />',
        "\t\t</linearGradient>",
        "\t</defs>",
    ]
    for sh in shapes:
        if sh["kind"] == "tile":
            rx = 0 if sh.get("full") else 118
            lines += _element("rect", ['width="512"', 'height="512"', f'rx="{rx}"', 'fill="url(#tile)"'])
        elif sh["kind"] == "ellipse":
            attrs = [
                f'cx="{sh["cx"]:.1f}"', f'cy="{sh["cy"]:.1f}"',
                f'rx="{sh["rx"]:.1f}"', f'ry="{sh["ry"]:.1f}"',
            ] + _attr_list(sh)
            if sh.get("rot"):
                attrs.append(f'transform="rotate({sh["rot"]} {sh["cx"]:.1f} {sh["cy"]:.1f})"')
            lines += _element("ellipse", attrs)
        else:
            lines += _element("path", [f'd="{sh["d"]}"'] + _attr_list(sh))
    lines.append("</svg>")
    return "\n".join(lines) + "\n"

def mascot_svg_shapes():
    s = [E(256, 494, 150, 16, fill="#05211d", opacity=0.18)]
    for x, y, r in [(52, 84, 5), (96, 40, 3.5), (452, 64, 4.5), (478, 150, 3.5)]:
        s.append(C(x, y, r, fill="#2dd4bf", opacity=0.75))
    s += mascot()
    return s

def make_icons():
    render(logo(simple=True), 512).save(STATIC / "icon-512.png", optimize=True)
    render(logo(simple=True), 192).save(STATIC / "icon-192.png", optimize=True)
    render(logo(simple=True, maskable=True), 512).save(
        STATIC / "icon-maskable-512.png", optimize=True
    )
    fav = render(logo(simple=True), 256)
    fav.save(STATIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    (STATIC / "icon.svg").write_text(
        to_svg(
            logo(simple=True),
            "Musang Online",
            "Musang, a wide-eyed civet night-watchman with a dark mask and amber eyes, "
            "inside a teal quota arc on a deep night-green tile.",
        )
    )
    print("apps/server/static/icon.svg apps/server/static/icon-192.png "
          "apps/server/static/icon-512.png apps/server/static/icon-maskable-512.png "
          "apps/server/static/favicon.ico")

def make_gif():
    frames = []
    for i in range(28):
        t = i / 27
        frame = gif_frame(t).convert("RGB")
        frames.append(frame.quantize(colors=192, method=Image.Quantize.MEDIANCUT))
    durations = [90] * len(frames)
    durations[-1] = 900
    durations[0] = 350
    frames[0].save(
        ASSETS / "demo.gif", save_all=True, append_images=frames[1:],
        duration=durations, loop=0, optimize=True,
    )
    print("packages/brand/assets/demo.gif")

def main():
    ASSETS.mkdir(parents=True, exist_ok=True)
    if "--ikon" in sys.argv:
        make_icons()
        return
    (ASSETS / "logo.svg").write_text(
        to_svg(
            logo(),
            "Musang Online",
            "Musang, a wide-eyed civet night-watchman with a dark mask and amber eyes, "
            "inside a teal quota arc on a deep night-green tile.",
        )
    )
    (ASSETS / "mascot.svg").write_text(
        to_svg(
            mascot_svg_shapes(),
            "Musang, the Musang Online mascot",
            "An original friendly civet night-watchman with a dark mask, wide amber eyes, "
            "a teal scarf with a crescent pin, a striped curling tail, and a quota gauge "
            "badge on its belly, waving hello.",
        )
    )
    banner().convert("RGB").save(ASSETS / "banner.png", optimize=True)
    social().convert("RGB").save(ASSETS / "social-preview.png", optimize=True)
    screenshot().convert("RGB").save(ASSETS / "screenshot-dashboard.png", optimize=True)
    print("packages/brand/assets/logo.svg packages/brand/assets/mascot.svg "
          "packages/brand/assets/banner.png packages/brand/assets/social-preview.png "
          "packages/brand/assets/screenshot-dashboard.png")
    make_gif()
    make_icons()

if __name__ == "__main__":
    main()
