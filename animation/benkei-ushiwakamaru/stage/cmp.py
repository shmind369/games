import sys;from PIL import Image
ks=sys.argv[2:];W=900;h=int(W*178/374);c=Image.new('RGB',(W*2+6,(h+6)*len(ks)))
for i,k in enumerate(ks):
    a=Image.open(f'../page/sb{k[:2]}.jpg').resize((W,h),1);b=Image.open(f'r{k}.jpg');q=int(b.width*178/374);y=(b.height-q)//2;b=b.crop((0,y,b.width,y+q)).resize((W,h),1);c.paste(a,(0,i*(h+6)));c.paste(b,(W+6,i*(h+6)))
c.save(sys.argv[1])
