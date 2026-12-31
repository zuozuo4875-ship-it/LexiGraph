"""Cross-check both WordNet projection summaries using independent Python.
No third-party packages. Run after 'node test.cjs > local-results.json'.
"""
import collections, gzip, json, sys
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
    assert s['edges']==len(pairs)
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

get_graph('tax')
get_graph('all')
