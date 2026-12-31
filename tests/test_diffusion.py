"""Independent checks for the WordNet personalized PageRank implementation."""
from fractions import Fraction
import math
from pathlib import Path
import unittest

from server.diffusion import explore
from source.mathwn.cli import extract

ROOT = Path(__file__).resolve().parents[1]


def fixture(rows):
    """Construct artificial synsets with explicit directed pointer tuples."""
    return {
        's': [[f'node{i}.n.01','n',[str(i)],'fixture',[],[[k,j,-1,-1] for k,j in row]]
              for i,row in enumerate(rows)],
        'z': [None for _ in rows],
    }


def exact_solution(adjacency, seed, alpha):
    """Solve (I - (1-alpha) P^T) x = alpha*e_seed in rational arithmetic.

    The adjacency lists are hand-specified independently from the input graph.
    """
    size = len(adjacency)
    aug = [[Fraction(i==j) for j in range(size)]+[alpha*int(i==seed)]
           for i in range(size)]
    for u,neighbors in enumerate(adjacency):
        links = neighbors or [seed]
        for v in links:
            aug[v][u] -= (1-alpha)/len(links)
    for j in range(size):
        i = next(k for k in range(j,size) if aug[k][j])
        aug[i],aug[j] = aug[j],aug[i]
        pivot = aug[j][j]
        aug[j] = [v/pivot for v in aug[j]]
        for k in range(size):
            if k == j:
                continue
            mult = aug[k][j]
            aug[k] = [v-mult*t for v,t in zip(aug[k],aug[j])]
    return [row[-1] for row in aug]


def independent_full_ball(rows, start, depth):
    """Uncapped all-pointer subgraph reached by sets, then a geometric walk sum.

    Sum alpha*(1-alpha)^k*Pr(X_k=v) for a walk with NO restart at each step
    but with redirects from dangling vertices. Alpha here is the default 1/4.
    """
    get = lambda i: {j for _,j,*_ in rows[i][5] if j!=i}
    members = {start}
    frontier = members.copy()
    dist = {start:0}
    for level in range(1,depth+1):
        frontier = {j for u in frontier for j in get(u)} - members
        members |= frontier
        dist.update({j:level for j in frontier})
    adj = {u:get(u) & members for u in members}
    prob, accumulated = {start:1.},dict.fromkeys(members,0.)
    weight = .25
    while weight/.25 > 1e-14:
        after = dict.fromkeys(members,0.)
        for u,pr in prob.items():
            accumulated[u] += weight*pr
            links = adj[u] or {start}
            for v in links:
                after[v] += pr/len(links)
        weight *= .75
        prob = after
    return accumulated,dist,adj


class DiffusionKernelTests(unittest.TestCase):
    def test_fractional_oracle_with_dangling_and_nonzero_seed(self):
        # 2 is the seed. 3 has no pointer back to 2. Do not symmetrize.
        adj = [[1,2],[0,3],[0,1,3],[]]
        data = fixture([[('@',j) for j in row] for row in adj])
        for restart in (Fraction(1,4),Fraction(2,5),Fraction(9,10)):
            r = explore(data,2,'all',2,float(restart))
            expected = exact_solution(adj,2,restart)
            self.assertEqual((r['nodes'],r['edges'],r['dangling']),(4,7,1))
            self.assertEqual(sum(expected),1)
            self.assertAlmostEqual(r['mass'],1,places=13)
            self.assertTrue(r['converged'])
            for x in [r['seed'],*r['results']]:
                self.assertAlmostEqual(x['score'],float(expected[int(x['word'])]),delta=5e-10)

    def test_empty_pointer_list_and_singleton(self):
        r = explore(fixture([[]]),0)
        self.assertEqual(r['results'],[])
        self.assertEqual(r['seed']['path'],['node0.n.01'])
        self.assertEqual(r['seed']['pointers'],[])
        self.assertEqual(r['seed']['score'],1)
        self.assertEqual((r['nodes'],r['edges'],r['dangling']),(1,0,1))
        self.assertEqual(r['trace'],[0.])

    def test_boundary_induction_and_missing_reverse(self):
        # Node 1 keeps an edge to another boundary node 2. Node 2 only
        # points outside the depth-1 graph. That makes it dangling here.
        data = fixture([[('@',1),('@',2)],[('~',2),('~',3)],[('~',3)],[]])
        r = explore(data,0,depth=1)
        self.assertEqual((r['nodes'],r['edges'],r['dangling'],r['capped']),(3,3,1,False))
        expected = exact_solution([[1,2],[2],[]],0,Fraction(1,4))
        for x in [r['seed'],*r['results']]:
            self.assertAlmostEqual(x['score'],float(expected[int(x['word'])]),delta=5e-10)
        expanded = explore(data,0,depth=2)
        self.assertEqual((expanded['nodes'],expanded['edges'],expanded['dangling']),(4,5,1))
        end = next(x for x in expanded['results'] if x['word']=='3')
        self.assertEqual(end['path'],['node0.n.01','node1.n.01','node3.n.01'])
        self.assertEqual(end['pointers'],['@','~'])

    def test_parallel_edges_self_loops_and_relation_filters(self):
        data = fixture([[('@',0),('!',1),('@i',1),('@i',1),('%p',2),('+',3),('~i',4)],
                        [('~',0)],[],[],[]])
        for family, expected in [('taxonomy',(3,3)),('structure',(4,4)),('all',(5,5))]:
            r = explore(data,0,family,1)
            self.assertEqual((r['nodes'],r['edges']),expected)
            self.assertEqual(len({x['synset'] for x in r['results']}),expected[0]-1)
            self.assertNotIn(r['seed']['synset'],{x['synset'] for x in r['results']})
            link = next(x for x in r['results'] if x['word']=='1')
            self.assertEqual(link['pointers'],['!' if family=='all' else '@i'])

    def test_depth_four_and_node_cap_are_independent(self):
        data = fixture([[('@',i+1)] for i in range(5)]+[[]])
        r = explore(data,0,'taxonomy',4,limit=5)
        self.assertFalse(r['capped'])  # Node 5 is beyond requested depth.
        self.assertEqual((r['nodes'],r['edges'],r['dangling']),(5,4,1))
        self.assertEqual(sorted(x['hops'] for x in r['results']),[1,2,3,4])
        partial = explore(data,0,'taxonomy',4,limit=4)
        self.assertTrue(partial['capped'])
        self.assertEqual(partial['nodes'],4)
        self.assertEqual(max(x['hops'] for x in partial['results']),3)

    def test_cap_is_stable_under_pointer_permutation_and_equal_scores(self):
        for order in ([4,3,2,1],[3,1,2,4]):
            g = fixture([[('~',i) for i in order],[],[],[],[]])
            r = explore(g,0,limit=3)
            self.assertTrue(r['capped'])
            self.assertEqual([x['word'] for x in r['results']],['1','2'])
            self.assertEqual(r['seed']['out_degree'],2)

    def test_return_limit_does_not_remove_walk_mass(self):
        data = fixture([[('~',i) for i in range(1,62)]]+[[] for _ in range(61)])
        r = explore(data,0)
        self.assertEqual((r['nodes'],r['edges'],r['dangling']),(62,61,61))
        self.assertEqual(len(r['results']),50)
        self.assertFalse(r['capped'])
        self.assertLess(r['seed']['score']+sum(x['score'] for x in r['results']),1)
        self.assertAlmostEqual(r['mass'],1,places=12)

    def test_nonconvergence_is_reported(self):
        data = fixture([[('@',1)],[]])
        r = explore(data,0,restart=.05)
        self.assertEqual(len(r['trace']),250)
        self.assertFalse(r['converged'])
        self.assertAlmostEqual(r['trace'][-1],2*(.95**250),places=12)
        self.assertAlmostEqual(r['mass'],1,places=12)

    def test_parameter_bounds(self):
        for kw in [dict(family='bad'),dict(depth=0),dict(depth=5),dict(restart=.049),
                   dict(restart=.901),dict(limit=1),dict(limit=2501),dict(restart=math.nan)]:
            with self.subTest(kw=kw),self.assertRaises(ValueError):
                explore(fixture([[]]),0,**kw)


class RealTaxonomyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = extract(ROOT/'LexiGraph-Research.html')
        cls.by_name = {r[0]:i for i,r in enumerate(cls.data['s'])}

    def test_all_targets_present(self):
        rows = self.data['s']
        self.assertEqual(len(rows),len(self.by_name))
        for row in rows:
            for symbol,j,*_ in row[5]:
                if not symbol or not isinstance(j,int) or not (0<=j<len(rows)):
                    self.fail('Invalid pointer in '+row[0])

    def test_forest_and_bank_against_independent_walk_sum(self):
        rows = self.data['s']
        for name,depth,count,edges,sinks,top in [
            ('forest.n.01',2,234,488,0,'tree.n.01'),
            ('bank.n.01',2,19,40,0,'slope.n.01'),
            ('bank.n.01',4,487,1163,1,'slope.n.01'),
        ]:
            with self.subTest(name=name,depth=depth):
                i = self.by_name[name]
                r = explore(self.data,i,depth=depth)
                expected,dist,adj = independent_full_ball(rows,i,depth)
                self.assertEqual((len(expected),sum(map(len,adj.values()))),(count,edges))
                self.assertEqual((r['nodes'],r['edges'],r['dangling']),(count,edges,sinks))
                self.assertEqual(r['results'][0]['synset'],top)
                self.assertTrue(r['converged'])
                self.assertFalse(r['capped'])
                self.assertEqual(r['iterations'],len(r['trace']))
                self.assertLess(r['trace'][-1],1e-10)
                self.assertAlmostEqual(r['mass'],1,places=12)
                self.assertEqual(len(r['results']),min(50,count-1))
                for x in [r['seed'],*r['results']]:
                    t = self.by_name[x['synset']]
                    self.assertAlmostEqual(x['score'],expected[t],delta=5e-10)
                    self.assertEqual(x['out_degree'],len(adj[t]))
                    self.assertEqual(x['hops'],dist[t])
                    self.assertEqual(x['path'][0],name)
                    self.assertEqual(x['path'][-1],x['synset'])
                    self.assertEqual(x['hops'],len(x['path'])-1)
                    self.assertEqual(len(x['pointers']),x['hops'])
                    for u,v,k in zip(x['path'],x['path'][1:],x['pointers']):
                        self.assertTrue(any(e[0]==k and e[1]==self.by_name[v]
                                            for e in rows[self.by_name[u]][5]))

    def test_forest_four_layer_default_cap(self):
        r = explore(self.data,self.by_name['forest.n.01'],depth=4)
        self.assertTrue(r['capped'])
        self.assertEqual((r['nodes'],r['edges'],len(r['results'])),(750,1775,50))
        self.assertEqual(r['results'][0]['synset'],'afforest.v.01')
        self.assertAlmostEqual(r['mass'],1)


if __name__=='__main__':
    unittest.main()
