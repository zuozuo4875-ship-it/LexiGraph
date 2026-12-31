"""Seed-biased PageRank on a bounded, directed WordNet neighbourhood."""
from collections import deque
import math

FAMILIES = {
    "taxonomy": {"@", "@i", "~", "~i"},
    "structure": {"@", "@i", "~", "~i", "%m", "#m", "%p", "#p", "%s", "#s"},
    "all": None,
}


def explore(data, start, family="all", depth=2, restart=.25, limit=750):
    if family not in FAMILIES or depth not in (1, 2, 3, 4) or not .05 <= restart <= .9:
        raise ValueError("请检查关系范围、搜索层数和重启概率")
    if not 2 <= limit <= 2500:
        raise ValueError("节点上限须在 2 到 2500 之间")
    rows = data['s']
    filt = FAMILIES[family]

    def neighbors(u):
        # Collapse parallel lexical and semantic pointers between two senses.
        # Stable IDs, not input order, decide membership at a truncated frontier.
        arcs = {}
        for k, v, *_ in rows[u][5]:
            if u != v and (filt is None or k in filt):
                arcs.setdefault(v, k)
        return arcs

    ids, distance, pred = [start], {start: 0}, {}
    q = deque([start])
    capped = False
    while q:
        u = q.popleft()
        if distance[u] >= depth:
            continue
        adj = neighbors(u)
        for v in sorted(adj):
            if v in distance:
                continue
            if len(ids) >= limit:
                capped = True
                break
            pred[v] = u, adj[v]
            distance[v] = distance[u] + 1
            ids.append(v)
            q.append(v)
        if capped:
            break

    graph = {u: [v for v in neighbors(u) if v in distance] for u in ids}
    # A zero-outdegree vertex sends its probability back to the seed.
    p = dict.fromkeys(ids, 0.)
    p[start] = 1.
    history = []
    for _ in range(250):
        new = dict.fromkeys(ids, 0.)
        new[start] = restart
        for u, adj in graph.items():
            if not adj:
                new[start] += (1-restart)*p[u]
            else:
                w = (1-restart)*p[u]/len(adj)
                for v in adj:
                    new[v] += w
        history.append(math.fsum(abs(p[u]-new[u]) for u in ids))
        p = new
        if history[-1] < 1e-10:
            break

    def describe(i):
        path, ptr = [rows[i][0]], []
        j = i
        while j != start:
            j, k = pred[j]
            path.append(rows[j][0])
            ptr.append(k)
        return dict(synset=rows[i][0], word=rows[i][2][0], zh=(data['z'][i] or [''])[0],
                    gloss=rows[i][3], hops=distance[i], out_degree=len(graph[i]),
                    score=p[i], path=path[::-1], pointers=ptr[::-1])

    order = sorted(ids[1:], key=lambda i: (-p[i], distance[i], i))
    return dict(seed=describe(start), family=family, depth=depth, restart=restart,
                nodes=len(ids), edges=sum(map(len, graph.values())), capped=capped, limit=limit,
                dangling=sum(not links for links in graph.values()), mass=math.fsum(p.values()),
                iterations=len(history), converged=history[-1] < 1e-10, trace=history,
                results=[describe(i) for i in order[:50]])

