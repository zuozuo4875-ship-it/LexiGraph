"""Cross-check worker stats and every benchmark product using independent Python.
No third-party packages. Run after 'node test.cjs > local-results.json'.
"""
import collections, gzip, json, struct, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent
graph_file = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / 'wn/data.json.gz'
results = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'local-results.json'
with gzip.open(graph_file,'rt',encoding='utf-8') as f:
    rows = json.load(f)['s']
out = json.loads(results.read_text(encoding='utf-8'))

def get_graph(name):
    ptr = [(i,p[1]) for i,r in enumerate(rows) for p in r[5] if name=='all' or p[0] in ('@','@i')]
    pairs = {(min(i,j),max(i,j)) for i,j in ptr if i!=j}
    n = len(rows)
    adj = [set() for _ in rows]
    for i,j in pairs:
        adj[i].add(j)
        adj[j].add(i)
    # Disjoint-set union, independent of the worker's breadth-first search.
    parent = list(range(n))
    def root(a):
        while parent[a]!=a:
            parent[a]=parent[parent[a]]
            a=parent[a]
        return a
    for i,j in pairs:
        parent[root(i)]=root(j)
    cc = collections.Counter(root(i) for i in range(n))
    s = out['stats'][name]
    assert s['components']==len(cc) and s['largest']==sorted(cc.values(),reverse=True)[:8]
    assert s['nodes']==n and s['rawLinks']==len(ptr)
    assert s['loops']==sum(i==j for i,j in ptr)
    assert s['edges']==len(pairs) and s['nnz']==2*len(pairs)
    assert s['csrBytes']==4*(n+1+len(pairs)*2) and s['denseBytes']==4*n*n
    assert s['meanDegree']==2*len(pairs)/n and s['density']==2*len(pairs)/(n*(n-1))
    degrees=list(map(len,adj))
    assert s['isolated']==degrees.count(0)
    for b in s['bins']:
        assert b['count']==sum(b['min']<=d<=(b['max'] if b['max'] is not None else n) for d in degrees)
    assert s['top']==[dict(id=i,degree=degrees[i]) for i in sorted(range(n),key=lambda i:(-degrees[i],i))[:12]]
    # Count all common neighbors for every undirected edge: each triangle
    # is seen once for each of its three edges.
    three_triangles = sum(len(adj[i]&adj[j]) for i,j in pairs)
    triples = sum(d*(d-1)//2 for d in degrees)
    assert 3*s['triangles']==three_triangles
    assert s['triples']==triples and s['clustering']==three_triangles/triples
    print(name, n, 'nodes', len(pairs), 'edges', len(cc), 'components', s['triangles'], 'triangles OK', flush=True)
    giant=cc.most_common(1)[0][0]
    first=min(i for i in range(n) if root(i)==giant)
    return [sorted(a) for a in adj],first

def bfs(adj,start,limit):
    q=collections.deque([start])
    seen={start}
    while q:
        v=q.popleft()
        yield v
        limit-=1
        if not limit: return
        for w in adj[v]:
            if w not in seen:
                q.append(w)
                seen.add(w)

def rng(seed):
    while True:
        seed = (1664525*seed+1013904223)%(2**32)
        yield seed/(2**32)

def f32(n):
    return struct.unpack('<f',struct.pack('<f',n))[0]

get_graph('tax')
adj,first=get_graph('all')
giant=list(bfs(adj,first,len(rows)))
for result in out['bench']:
    n,d,seed = result['size'],result['dim'],result['seed']
    if n==len(rows):
        graph=adj
        assert result['selection']=='all' and result['start'] is None
    else:
        start=giant[int(next(rng(seed))*len(giant))]
        assert start==result['start'] and result['selection']=='bfs'
        rank={i:k for k,i in enumerate(bfs(adj,start,n))}
        graph=[sorted(rank[j] for j in adj[i] if j in rank) for i in rank]
    assert sum(map(len,graph))==result['nnz']
    # Generate the exact binary32 feature stream once, then implement A*X as
    # a scalar dot sum per output (row, channel), rounding after every add.
    import array
    gen=rng(seed)
    x=array.array('f',(next(gen)*2-1 for _ in range(n*d)))
    total=0.
    for neighbors in graph:
        for channel in range(d):
            elem=0.
            for j in neighbors:
                elem=f32(elem+x[d*j+channel])
            total+=elem
    for which in ('adj','csr','dense'):
        if result[which]:
            assert result[which]['checksum']==total and result[which]['maxAbs']==0 and result[which]['maxRel']==0
    print('A*X', n, d, 'checksum', total, 'OK',flush=True)
