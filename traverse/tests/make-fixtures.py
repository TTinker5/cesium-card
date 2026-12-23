# Builds test data and the reference answers from GDAL, PROJ, Shapely, SciPy, NetworkX and pysheds.
import json, subprocess, sys, os, numpy as np, rasterio, networkx as nx
from rasterio.transform import from_origin
from rasterio.features import rasterize
from pyproj import Geod, Transformer
from shapely.geometry import shape, Polygon, LineString, Point, mapping
from shapely.ops import transform
from scipy.ndimage import distance_transform_edt, gaussian_filter
out = sys.argv[1]; os.makedirs(out, exist_ok=True); rng = np.random.default_rng(7); R = {}
geod = Geod(ellps="WGS84")
# --- distance and area
pts = [[-82.55,35.59,-82.49,35.62],[0,0,10,45],[179.5,-17,-179.5,-16],[-80,32.8,-79.9,32.9],[10,80,40,81],[-122.4,37.8,139.7,35.7]]
R["dist"] = [{"p":p,"m":geod.inv(*p)[2]} for p in pts]
def blob(lon,lat,r,n=40):
    a=np.linspace(0,2*np.pi,n,endpoint=False); rr=r*(0.7+0.3*rng.random(n)); c=[[lon+rr[i]*np.cos(a[i]),lat+rr[i]*np.sin(a[i])*0.8] for i in range(n)]; return c+[c[0]]
polys=[blob(-82.55,35.6,0.05),blob(-79.9,32.8,0.3),blob(15,68,0.2),blob(-60,-3,0.5)]
def dens(p,k=60):
    o=[]
    for a,b in zip(p,p[1:]):
        for t in range(k): o.append([a[0]+(b[0]-a[0])*t/k,a[1]+(b[1]-a[1])*t/k])
    return o
R["area"]=[{"ring":p,"m2":abs(geod.polygon_area_perimeter(*zip(*dens(p)))[0])} for p in polys]
# --- terrain on a metric grid
n=400; cell=10.0
def fractal(n):
    z=np.zeros((n,n))
    for s,a in ((60,420),(25,130),(9,35),(3,6)): 
        f=gaussian_filter(rng.standard_normal((n,n)),s,mode="wrap"); z+=a*f/f.std()*0.5
    return (z-z.min()+300)
dem=np.round(fractal(n)*256)/256; dem=dem.astype("float32"); dem.tofile(f"{out}/dem.f32")
with rasterio.open(f"{out}/dem.tif","w",driver="GTiff",width=n,height=n,count=1,dtype="float32",crs="EPSG:32617",transform=from_origin(300000,3950000,cell,cell),nodata=-9999) as d: d.write(dem,1)
def dump(name,cmd):
    subprocess.run(cmd,check=True,stdout=subprocess.DEVNULL); rasterio.open(f"{out}/{name}.tif").read(1).astype("float32").tofile(f"{out}/{name}.f32")
for k,a in (("slope",[]),("aspect",["-zero_for_flat"]),("hillshade",[])): dump(k,["gdaldem",k,f"{out}/dem.tif",f"{out}/{k}.tif",*a])
ox,oy=210,190
# gdal_viewshed's default method skips cells to save time and under-reports on rolling ground, so the
# reference is a plain ray trace: one ray per cell, sampled every 2 m with bilinear interpolation.
from scipy.ndimage import map_coordinates
Dm=dem.astype(float); K=.85714/(2*6378137); eye=Dm[oy,ox]+2; vis=np.zeros((n,n),"uint8"); vis[oy,ox]=1
for j in range(oy-150,oy+151):
    for i in range(ox-150,ox+151):
        L=np.hypot(i-ox,j-oy)*cell
        if L==0 or L>1500: continue
        t=np.arange(1.0,L-cell,2.0)/L; need=(Dm[j,i]-L*L*K-eye)/L
        if len(t) and (((map_coordinates(Dm,[oy+(j-oy)*t,ox+(i-ox)*t],order=1)-(t*L)**2*K-eye)/(t*L)).max()>need+1e-9): continue
        vis[j,i]=1
vis.tofile(f"{out}/viewshed.u8")
R["view"]={"ox":ox,"oy":oy,"md":1500}
# --- distance transform with unequal cells
m=(rng.random((n,n))>0.9995); m.astype("uint8").tofile(f"{out}/mask.u8"); distance_transform_edt(~m,sampling=[9.7,10.0]).astype("float32").tofile(f"{out}/edt.f32")
# --- polygon burn on a Web Mercator grid
Z=13; res=2*np.pi*6378137/(256*2**Z)
t=Transformer.from_crs(4326,3857,always_xy=True)
g=[transform(t.transform,Polygon(p)) for p in polys[:1]]; minx,miny,maxx,maxy=g[0].bounds; OX=np.pi*6378137
x0=int((minx+OX)//res)-5; y0=int((OX-maxy)//res)-5; w=int((maxx-minx)/res)+12; h=int((maxy-miny)/res)+12
b=rasterize([(g[0],1)],out_shape=(h,w),transform=from_origin(x0*res-OX,OX-y0*res,res,res)); b.astype("uint8").tofile(f"{out}/burn.u8")
R["burn"]={"ring":polys[0],"z":Z,"x0":x0,"y0":y0,"w":w,"h":h}
# --- nearest distances in a local equidistant projection
tr=Transformer.from_crs(4326,"+proj=aeqd +lat_0=35.6 +lon_0=-82.55 +datum=WGS84",always_xy=True).transform
def rp(): return [-82.55+rng.uniform(-.03,.03),35.6+rng.uniform(-.025,.025)]
A=[Polygon(blob(*rp(),0.0006,8)) for _ in range(300)]+[Point(rp()) for _ in range(100)]
def walk():
    p=rp(); c=[p]
    for _ in range(12): p=[p[0]+rng.normal(0,.0015),p[1]+rng.normal(0,.0012)]; c.append(p)
    return LineString(c)
B=[walk() for _ in range(25)]+[Polygon(blob(*rp(),0.002,12)) for _ in range(12)]
pa=[transform(tr,x) for x in A]; pb=[transform(tr,x) for x in B]
R["near"]={"A":[mapping(x) for x in A],"B":[mapping(x) for x in B],"d":[min(x.distance(y) for y in pb) for x in pa]}
# --- shortest paths on a random street grid
G=nx.Graph(); k=18; P={}
for i in range(k):
    for j in range(k): P[(i,j)]=(-82.6+i*.002+rng.uniform(-.0005,.0005),35.55+j*.0016+rng.uniform(-.0004,.0004))
lines=[]; cls=["primary","secondary","tertiary","minor","service"]; spd=dict(primary=50,secondary=43,tertiary=35,minor=26,service=14)
for i in range(k):
    for a,b in [((i,j),(i,j+1)) for j in range(k-1)]+[((j,i),(j+1,i)) for j in range(k-1)]:
        if rng.random()<.12: continue
        c=cls[rng.integers(5)]; d=geod.inv(*P[a],*P[b])[2]; lines.append({"c":[P[a],P[b]],"class":c}); G.add_edge(a,b,w=d/1000/spd[c]*60)
T=nx.single_source_dijkstra_path_length(G,(3,3),weight="w")
R["net"]={"lines":lines,"start":P[(3,3)],"T":[[*P[q],T.get(q)] for q in P if q in G]}
# --- drainage: same river, same terrain, pysheds HAND
np.in1d = np.isin  # pysheds still calls the old name
from pysheds.grid import Grid
from pysheds.view import Raster, ViewFinder
grid=Grid.from_raster(f"{out}/dem.tif"); D=grid.read_raster(f"{out}/dem.tif")
# Both sides start from the same pit-free terrain, so the test compares routing, not pit filling.
fl=grid.resolve_flats(grid.fill_depressions(grid.fill_pits(D)),eps=0.01).astype("float32"); np.asarray(fl).tofile(f"{out}/filled.f32"); fd=grid.flowdir(fl); acc=grid.accumulation(fd); riv=np.asarray(acc)>4000
H=np.asarray(grid.compute_hand(fd,fl,Raster(riv,viewfinder=fd.viewfinder))).astype("float32"); H.tofile(f"{out}/hand.f32"); riv.astype("uint8").tofile(f"{out}/river.u8")
R["n"]=n; R["cell"]=cell; json.dump(R,open(f"{out}/ref.json","w"))
