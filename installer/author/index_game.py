"""What is in every archive of the game (names, sizes, fingerprints): what make_recipe.py looks things up in.
usage: index_game.py <game romfs> <out index.pkl>"""
import sys,os,hashlib,pickle,concurrent.futures as cf
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,next(p for p in (os.path.join(HERE,'..','package','builder'),os.path.join(HERE,'..','pkg','builder')) if os.path.isdir(p)))
import gamefiles as g
def start(r): global G; G=g.Game(r)
def one(f):
    try: s=g.sarc(G.read('Pack/Actor/'+f))
    except (g.BuildError,ValueError,IndexError): return f[:-8],None
    return f[:-8],[(k,hashlib.sha1(d).digest()[:10],len(d)) for k,d in s.items()]
if __name__=='__main__':
    GAME,OUT=sys.argv[1:3]; l=sorted(f for f in os.listdir(os.path.join(GAME,'Pack','Actor')) if f.endswith('.pack.zs'))
    with cf.ProcessPoolExecutor(initializer=start,initargs=(GAME,)) as ex: I=dict(ex.map(one,l,chunksize=32))
    pickle.dump(I,open(OUT,'wb')); print(len(I),'archives')
