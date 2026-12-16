#!/usr/bin/env python3
"""Draw Scrollink Press, an original, deliberately tiny display face.

No fonts, glyph references, input images or network are used. All outlines
are below, in a 100-square drawing grid with Y down. Bars have a soft inside
edge and sheared paper-cut end. The large strokes taper at intersections.
Only the app's fixed exhibit titles and bilingual signature use this face;
body text, people's names, mutable project titles and exports never do.

The static CSS is checked in. Building the site needs no Python. Optional
regeneration: Python 3.11+, fontTools 4.61.1. The optional proof uses Pillow.
  python3 product/scripts/press-type.py --write
  python3 product/scripts/press-type.py --check
  python3 product/scripts/press-type.py --proof ../scrollink-press.png
"""
from base64 import b64encode
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from argparse import ArgumentParser
from fontTools.fontBuilder import FontBuilder
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.pens.areaPen import AreaPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.svgLib.path import parse_path

ROOT=Path(__file__).resolve().parent.parent
FAMILY="Scrollink Press"
glyphs={}
metrics={}
cmap={}

def glyph(char,advance=100):
    def make(fn):
        global current
        name='.notdef' if not char else 'uni%04X'%ord(char)
        assert name not in glyphs
        pen=TTGlyphPen(None)
        quad=Cu2QuPen(pen,max_err=0.8,reverse_direction=False)
        current=TransformPen(quad,(10,0,0,-10,0,880))
        fn()
        g=pen.glyph()
        g.recalcBounds(None)
        assert g.xMin>=-2 and g.xMax<=advance*10+1,(char,g.xMin,g.xMax)
        assert g.yMin>=-120 and g.yMax<890,(char,g.yMin,g.yMax)
        if char:cmap[ord(char)]=name
        glyphs[name]=g
        metrics[name]=(int(advance*10),g.xMin)
        return fn
    return make

def path(data,hole=False):
    # Normalize contour order in drawing coordinates, before reflecting Y.
    outline=RecordingPen()
    parse_path(data,outline)
    area=AreaPen()
    outline.replay(area)
    assert area.value!=0
    reverse=(area.value<0)!=hole
    outline.replay(ReverseContourPen(current) if reverse else current)

def box(x,y,w,h,r=0.65,hole=False):
    r=max(0,min(r,w/2,h/2))
    b=x+w;d=y+h
    path(f'M{x+r} {y} H{b-r} Q{b} {y} {b} {y+r} V{d-r} Q{b} {d} {b-r} {d} '
         f'H{x+r} Q{x} {d} {x} {d-r} V{y+r} Q{x} {y} {x+r} {y}Z',hole)

def bar(a,y,b,h=11.3,cut=2.5):
    path(f'M{a+.7} {y}H{b-.8}Q{b} {y} {b} {y+.85}L{b-cut} {y+h-1.2}'
         f'Q{b-cut-.3} {y+h} {b-cut-1.5} {y+h}H{a}V{y+.7}Q{a} {y} {a+.7} {y}Z')

def frame(x,y,w,h,t=10,s=None,r=3.2):
    side=s or t+1
    box(x,y,w,h,r)
    box(x+side,y+t,w-side*2,h-t*2,.9,True)

def stem(x,y,w,end):
    box(x,y,w,end-y,.55)

def stroke(x1,y1,x2,y2,w):
    length=((x2-x1)**2+(y2-y1)**2)**.5
    nx=(y2-y1)*w/(2*length)
    ny=(x1-x2)*w/(2*length)
    path(f'M{x1+nx} {y1+ny} L{x2+nx} {y2+ny} L{x2-nx} {y2-ny} L{x1-nx} {y1-ny}Z')

@glyph('')
def missing():
    frame(10,12,80,76,5,5,1)

# The first line is an opened fold. The same "分" occurs a second time;
# the smaller right half of "份" below is separately spaced, not stretched.
@glyph('分')
def split():
    path('M32 4 L45.5 8 C40 23 28.5 37.5 11.5 47 L3.5 36 C18 27 26.5 16 32 4Z')
    path('M67 4 C73 17 82 27 96.5 35 L89 47 C73 37 60 24 54.5 8Z')
    path('M21 43 H78 Q82 43 82 47 L80 78 C79 90 75 95 65 95 H52 L48 83 H61 '
         'Q66 83 66.5 76 L68 55 H21Z')
    path('M34 52 H48 C47 74 37 88 14 96 L6 85 C23 79 32.5 69 34 52Z')

@glyph('享')
def enjoy():
    path('M38 4 L54 3 L59 14 H42Z')
    bar(5,12,95,10.4)
    frame(16,26,68,24,7.9,13,2.7)
    path('M15 54 H81 L84 62 L55 77 L47 69 L60 63 H15Z')
    bar(4,70,96,10)
    path('M44 67 H57 V86 Q57 96 46 96 H31 L28 86 H41 Q44 86 44 83Z')

# The compact title keeps both hands on a shared horizontal register.
def hand():
    bar(3.5,21,35,11.5,1)
    path('M15 4 H27 V84 Q27 96 16 96 H7 L4 84 H12 Q15 84 15 81Z')
    path('M3 52 Q19 49 35 42 L35 54 Q20 61 5 65Z')

@glyph('拼')
def join_():
    hand()
    path('M39 9 L50 4 Q58 14 61 22 L50 26 Q46 18 39 9Z')
    path('M79 3 L92 7 Q87 18 81 26 H68 Q75 15 79 3Z')
    bar(37.5,22,96,11.6)
    path('M48 27 H60 V52 Q60 82 40 97 L31 87 Q48 74 48 52Z')
    stem(74,28,12,96)
    bar(35.5,49,97.5,11.5)

@glyph('接')
def connect():
    hand()
    path('M56 4 H69 L73 15 H60Z')
    bar(38,13,94,9.8)
    path('M43 25 L54 22 L61 37 H48Z')
    path('M78 22 L90 24 L82 37 H69Z')
    bar(36,34,97,9.6)
    bar(35.5,51,97,9.6)
    path('M56 41 L69 43 Q63 55 56 66 Q76 73 96 85 L89 96 Q66 80 40 72 Q48 59 56 41Z')
    path('M74 57 L87 58 Q80 90 38 97 L33 86 Q69 80 74 57Z')

@glyph('长')
def long_():
    path('M23 4 H36 V78 L57 69 L59 82 L28 96 L19 86 Q23 83 23 80Z')
    path('M75 4 L87 12 Q70 29 47 39 L39 28 Q59 20 75 4Z')
    bar(4,41,97,12.2)
    path('M59 48 Q70 72 98 83 L90 96 Q58 83 45 50Z')

@glyph('图')
def plate_():
    frame(6,6,88,89,9.6,11.5,3.2)
    path('M37 17 L48 19 L44 24 H73 L76 30 Q57 55 23 60 L18 52 Q44 48 59 33 H38 Q33 39 25 44 L19 37 Q30 30 37 17Z')
    path('M38 31 Q53 46 81 50 L77 59 Q46 54 31 37Z')
    path('M44 52 Q55 55 65 60 L60 68 Q50 62 39 59Z')
    path('M33 65 Q54 68 69 75 L64 83 Q49 76 29 73Z')

@glyph('匿')
def anon_():
    path('M8 7 H95 L93 17.5 H20 V83 H96 L94 94 H8Z')
    bar(24,25,93,8.5,1.5)
    stem(35,20,10.8,39)
    stem(68,20,10.8,39)
    path('M46 35 L58 38 Q50 58 27 70 L21 61 Q38 52 46 35Z')
    bar(24,42,94,8.8,1.7)
    frame(39,55,48,24.4,7.6,10.8,1.6)

@glyph('名')
def name_():
    path('M35 3 L50 6 L43 16 H81 L86 23 Q62 56 8 68 L3 56 Q46 48 65 27 H34 Q26 35 13 42 L5 32 Q24 23 35 3Z')
    path('M31 27 Q43 34 52 42 L42 50 Q34 42 23 35Z')
    path('M24 53 H88 Q91 53 91 56 V96 H78 V91 H37 V96 H24Z')
    box(37,64,41,16,.4,True)

@glyph('对')
def pair():
    path('M5 14 H43 Q47 14 47 18 Q45 40 38 56 Q32 76 13 92 L4 82 '
         'Q19 70 26 55 Q31 40 33 26 H5Z')
    path('M15 30 Q37 53 50 75 L39 83 Q26 60 5 38Z')
    bar(48,23,97,12.2,2.5)
    path('M74 5 H88 V82 Q88 95 74 95 H58 L54 81 H70 Q74 81 74 77Z')
    path('M58 41 Q67 56 71 68 L59 73 Q55 59 47 46Z')

@glyph('话')
def speak():
    path('M15 4 Q26 13 33 23 L22 31 Q14 20 5 12Z')
    path('M4 34 H25 Q28 34 28 37 V72 L36 66 L37 80 L19 94 L12 84 Q15.5 81 15.5 77 V46 H4Z')
    path('M38 11 Q72 10 88 4 L95 15 Q72 21 42 23Z')
    bar(33,32,97,11.6)
    stem(58,14,13.5,58)
    path('M41 53 H89 Q92 53 92 56 V95 H79.5 V91 H53.5 V95 H41Z')
    box(53.5,64,26,16,.4,True)

@glyph('不')
def separate():
    bar(6,10,94,13.4)
    path('M47 20 L63 21 Q48 53 11 74 L3 62 Q32 46 47 20Z')
    stem(42,39,14.5,95)
    path('M69 36 Q83 46 97 60 L88 72 Q75 58 60 47Z')

@glyph('身')
def self_():
    path('M38 3 H54 L47 17 H32Z')
    path('M18 13 H79 Q82 13 82 16 V83 Q82 96 69 96 H51 L48 84 H65 Q69 84 69 80 V24 H31 V62 H18Z')
    bar(26,30,75,9,0)
    bar(26,45,74,9,0)
    path('M5 61 L76 58 L75 68 L6 73Z')
    path('M87 36 L97 44 Q70 82 11 96 L4 84 Q57 72 87 36Z')

@glyph('份')
def share():
    path('M22 4 L35 7 Q27 36 8 56 L2 42 Q16 27 22 4Z')
    stem(14.4,30,12.6,95)
    path('M48 5 L60 8 Q55 29 39 46 L29.5 37 Q42 24 48 5Z')
    path('M80 5 Q85 23 98 34.5 L90.5 45 Q75 31 68 8Z')
    path('M43 45 H87 Q91 45 91 49 L89 79 Q88 95 77 95 H65 L62 83 H72 Q76 83 76.5 77 L78 56.5 H43Z')
    path('M51 53 H64 Q62.5 80 39 96 L30 86 Q49 74 51 53Z')

# The repeated falling arms above a bound stack form "叠". Wider counters
# in this pair keep the two-character lock-up clear at navigation sizes.
def fork(x,y,w,h,thickness):
    t=thickness
    path(f'M{x+1} {y} H{x+w-4} L{x+w-2} {y+t*.9} Q{x+w*.66} {y+h*.89} {x+3} {y+h} '
         f'L{x} {y+h-t} Q{x+w*.52} {y+h-t-.4} {x+w*.59} {y+t} H{x+1}Z')
    path(f'M{x+w*.34} {y+t-1} Q{x+w*.48} {y+h-t-1} {x+w} {y+h-t} '
         f'L{x+w-2.8} {y+h} Q{x+w*.38} {y+h-1} {x+w*.14} {y+t-1}Z')

@glyph('叠')
def stack():
    fork(22,3,56,21,6.5)
    fork(6,25,42,22,6.7)
    fork(52,25,42,22,6.7)
    path('M5 48 H95 V64 H84 V55 H16 V64 H5Z')
    path('M20 58 H80 V91 H69 V64.5 H31 V91 H20Z')
    box(26,68,46,5.7)
    box(26,77.6,46,5.7)
    bar(4,87,96,8.4,2)

@glyph('影')
def film():
    frame(9,5,51,29,7,10.7,2)
    box(15,16.3,39,6.2)
    box(29,32,13,11,0)
    bar(4,39,61,8.4,1.8)
    frame(10,51,48,20,6.6,10.2,1.5)
    path('M28 69 H40 V87 Q40 96 31 96 H23 L21 86 H26 Q28 86 28 84Z')
    path('M14 73 L24 76 Q20 87 12 94 L3 88 Q10 81 14 73Z')
    path('M50 72 Q56 78 60 86 L50 91 Q47 84 42 77Z')
    path('M84 4 L95 11 Q83 27 66 36 L59 26 Q73 19 84 4Z')
    path('M86 31 L96 38 Q84 55 66 65 L59 54 Q75 46 86 31Z')
    path('M87 59 L98 66 Q85 87 63 96 L55 85 Q75 77 87 59Z')

@glyph('工')
def beam():
    bar(10,11,91,13.3)
    stem(43,19,14,84)
    bar(4,78,97,13.8)

@glyph('作')
def make():
    path('M23 4 L36 7 Q28 36 8 56 L2 42 Q17 27 23 4Z')
    stem(15,30,12.6,95)
    path('M49 4 L62 7 Q56 32 40 52 L30 44 Q43 27 49 4Z')
    bar(47,19,97,12,2.5)
    stem(51,27,13.5,95)
    bar(60,42,92,11.6)
    bar(60,65,94,11.7)

@glyph('台')
def desk():
    path('M36 4 L52 7 Q42 22 29 33 L74 31 L66 21 L78 15 Q90 30 97 44 L84 50 L81 43 '
         'L19 46 Q13 46 9 48 L4 34 Q15 32 36 4Z')
    path('M13 53 H84 Q87 53 87 56 V95 H74 V91.5 H26 V95 H13Z')
    box(26,64.5,48,15.6,.5,True)

@glyph('登')
def up():
    path('M8 8 H43 L48 16 Q37 37 8 50 L2 39 Q22 31 31 19 H8Z')
    path('M10 21 L23 31 L16 38 L4 29Z')
    path('M61 4 Q69 25 98 38 L91 49 Q62 35 50 8Z')
    stroke(65,25,81,9,9.5)
    stroke(78,34,92,20,9.5)
    bar(30,32,71,9.2,1.8)
    frame(17,46,66,26,8.5,12)
    stroke(28,72,35,87,11.2)
    stroke(71,72,64,87,11.2)
    bar(5,84,96,10.4)

@glyph('录')
def record():
    path('M17 7 H80 Q84 7 84 11 V44 H71 V17 H17Z')
    box(19,23,56,9.4)
    bar(6,38,95,10.3)
    path('M43 46 H56 V84 Q56 96 44 96 H29 L26 84 H40 Q43 84 43 81Z')
    path('M18 50 L35 61 L27 70 L10 59Z')
    path('M5 78 L40 63 L43 74 L10 91Z')
    path('M55 50 Q66 73 97 80 L90 92 Q59 82 49 55Z')
    stroke(67,66,84,54,10.5)

@glyph('已')
def in_():
    path('M10 10 H83 Q87 10 87 14 V55 H73 V22 H10Z')
    box(20,39,58,12)
    path('M10 30 H24 V75 Q24 81 31 81 H73 Q81 81 81 65 L95 70 Q94 94 76 94 H26 Q10 94 10 79Z')

@glyph('或')
def instead():
    bar(5,19,96,11.2)
    path('M51 5 H64 Q65 54 77 74 Q83 84 85 79 L88 66 L98 73 Q97 95 85 96 Q74 97 67 84 Q52 61 51 5Z')
    frame(10,37,37,30,9.4,10.2,2.6)
    path('M5 76 L48 68 L50 79 L7 88Z')
    path('M80 36 L92 40 Q82 77 48 97 L39 88 Q70 72 80 36Z')
    stroke(76,7,87,17,9)

@glyph('注')
def water():
    stroke(11,9,29,21,11.5)
    stroke(7,34,24,46,11.5)
    path('M20 56 L31 63 L15 95 L3 88Z')
    stroke(54,6,69,21,12.5)
    bar(34,23,93,11.7)
    stem(56,29,13.2,87)
    bar(37,50,90,11.5)
    bar(29,80,97,12.4)

@glyph('册')
def book():
    for x in (13,55):
        path(f'M{x} 8 H{x+31} Q{x+35} 8 {x+35} 12 V84 Q{x+35} 95 {x+24} 95 H{x+16} '
             f'L{x+14} 83 H{x+21} Q{x+23} 83 {x+23} 80 V20 H{x+11} V45 '
             f'Q{x+11} 79 {x-1} 96 L{x-11} 87 Q{x} 72 {x} 45Z')
    bar(3,43,98,11.6)

@glyph('，',34)
def comma():
    path('M8 69 H20 Q23 69 23 72 V78 Q23 91 7 97 L3 91 Q11 88 12 84 H8 Q5 84 5 81 V72 Q5 69 8 69Z')

@glyph('。',37)
def point():
    path('M18 65 A13.2 13.2 0 1 1 17.99 65Z')
    path('M18 72 A6.2 6.2 0 1 1 17.99 72Z',True)

# A drawn Latin wordmark. The curved strips on S and diagonal terminals
# share a tangent with the folded paper emblem, not a stock sans.
@glyph('S',67)
def curve():
    path('M62 31 H46 C45 25 41 22 33 22 C26 22 21 25 21 30 Q21 35 29 37 L45 41 '
         'C58 44 64 51 64 64 C64 80 52 90 33 90 Q5 90 3 65 H20 Q22 75 34 75 '
         'C42 75 47 72 47 66 Q47 60 38 58 L23 54 Q4 49 4 32 C4 17 16 7 33 7 Q60 7 62 31Z')

@glyph('c',61)
def c():
    path('M59 52 H43 Q41 43 32 43 C23 43 19 50 19 59 C19 69 24 76 32 76 '
         'Q41 76 43 67 H59 Q56 90 32 90 C14 90 2 78 2 59 C2 41 15 29 32 29 Q55 29 59 52Z')

@glyph('r',42)
def r():
    path('M4 31 H20 V40 Q26 28 41 30 L39 47 Q21 45 21 61 V88 H4Z')

@glyph('o',65)
def o():
    path('M32.5 29 C51 29 63 42 63 59.5 C63 77 51 90 32.5 90 C14 90 2 77 2 59.5 C2 42 14 29 32.5 29Z')
    path('M32.5 43 C41 43 46 50 46 59.5 C46 70 41 76 32.5 76 C24 76 19 70 19 59.5 C19 50 24 43 32.5 43Z',True)

@glyph('l',26)
def l():
    path('M4.5 9 H21.5 V88 H4.5Z')

@glyph('i',26)
def i():
    box(4.5,30.5,17,57.5,.6)
    box(4,7,18,16.8,5.6)

@glyph('n',64)
def n():
    path('M4 31 H20 V38 Q26 29 39 29 Q60 29 60 53 V88 H43 V56 Q43 44 33 44 Q21 44 21 58 V88 H4Z')

@glyph('k',61)
def k():
    box(4,9,17,79)
    path('M15 57 L39 31 H59 L36 56 L60 88 H40 L24.5 67 L16 76Z')

def build():
    fb=FontBuilder(1000,isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=880,descent=-120,lineGap=0)
    fb.setupNameTable(dict(familyName=FAMILY,styleName='Bold',fullName=FAMILY+' Bold',
        psName='ScrollinkPress-Bold',uniqueFontIdentifier='1.000;Scrollink;ScrollinkPress-Bold',
        version='Version 1.000',designer='Scrollink',description='Original fixed-heading artwork for Scrollink.'))
    fb.setupOS2(sTypoAscender=880,sTypoDescender=-120,sTypoLineGap=0,usWinAscent=880,usWinDescent=120,
                fsType=0,usWeightClass=700,fsSelection=(1<<5)|(1<<7),version=4,sCapHeight=810,sxHeight=585)
    fb.setupPost(keepGlyphNames=False)
    fb.setupMaxp()
    fb.font['head'].macStyle=1
    fb.font.recalcTimestamp=False
    fb.font['head'].created=fb.font['head'].modified=3880051200
    plain=BytesIO();fb.font.save(plain)
    fb.font.flavor='woff'
    web=BytesIO();fb.font.save(web)
    data=web.getvalue()
    parsed=TTFont(BytesIO(data),checkChecksums=2)
    assert set(parsed.getBestCmap())==set(cmap)
    assert len(data)<10000
    return plain.getvalue(),data

def show(data,output):
    from PIL import ImageFont,Image,ImageDraw
    canvas=Image.new('RGB',(1460,1000),'#fbfaf6')
    draw=ImageDraw.Draw(canvas)
    def line(x,y,size,words,color='#171916'):
        face=ImageFont.truetype(BytesIO(data),size)
        draw.text((x,y),words,font=face,fill=color,anchor='lt')
    line(45,37,125,'拼接长图，')
    line(45,192,125,'匿名','#c53722');line(295,192,125,'分享。')
    line(868,50,79,'叠影Scrollink')
    line(868,163,23,'叠影Scrollink')
    line(868,218,48,'工作台')
    line(868,292,32,'登录或注册叠影')
    line(45,399,54,'拼接长图，')
    line(45,462,54,'匿名分享。')
    line(45,554,37,'拼接长图，')
    line(45,598,37,'匿名分享。')
    line(510,386,105,'已登录或注册叠影')
    line(510,545,107,'工作台')
    line(45,705,108,'拼 接 长 图 匿 名 享'.replace(' ',''))
    line(910,705,104,'叠影')
    line(45,881,19,'叠影Scrollink')
    line(45,930,16,'叠影Scrollink')
    line(380,875,35,'登录叠影')
    line(380,932,23,'登录或注册叠影')
    canvas.save(output)

def main():
    p=ArgumentParser(description=__doc__)
    p.add_argument('--write',action='store_true')
    p.add_argument('--check',action='store_true')
    p.add_argument('--proof',type=Path)
    a=p.parse_args()
    plain,data=build()
    code=b64encode(data).decode('ascii')
    css=('/* Scrollink Press • generated by scripts/press-type.py • original fixed-title glyphs */\n'
         '@font-face{font-family:"Scrollink Press";font-style:normal;font-weight:700;'
         'font-display:swap;src:url(data:font/woff;base64,'+code+') format("woff")}\n')
    for folder in ('web','client'):
        path=ROOT/folder/'press.css'
        if a.write:path.write_text(css,encoding='utf8')
        if a.check:assert path.read_text(encoding='utf8')==css,path
    if a.proof:show(plain,a.proof)
    print('Glyphs:',len(cmap),''.join(map(chr,cmap)))
    print('WOFF:',len(data),'SHA256:',sha256(data).hexdigest())
    print('CSS:',len(css.encode('utf8')),'SHA256:',sha256(css.encode('utf8')).hexdigest())

if __name__=='__main__':main()
