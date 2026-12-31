// WordNet taxonomy only. Definitions, conventions and tests: mathwn/README.md.
const Sim = (() => {
  'use strict';
  let rows, meta;
  const memo = new Map();

  function init(S, extra) {
    if (!S || !extra?.axes?.n || !extra?.axes?.v || !extra.ic ||
        S.length !== extra.depth?.length || S.length !== extra.count?.length) {
      throw new Error('词库与层级数据版本不一致');
    }
    rows = S;
    meta = extra;
    memo.clear();
  }

  const has = id => Number.isInteger(id) && !!rows?.[id];
  const valid = id => has(id) && (rows[id][1] === 'n' || rows[id][1] === 'v');
  // Accept a full alternate per-ID vector as well as the compact default table.
  const ic = id => typeof meta.ic.length === 'number' ?
    meta.ic[id] : meta.ic[rows[id][1]][meta.count[id]];

  // Breadth-first upward paths. A synset is always its own ancestor at 0 hops.
  function ascent(id) {
    if (memo.has(id)) return memo.get(id);
    const hops = new Map([[id, 0]]), prev = new Map(), queue = [id];
    for (let i = 0; i < queue.length; i++) {
      const u = queue[i];
      for (const [rel, v] of rows[u][5]) {
        if ((rel !== '@' && rel !== '@i') || hops.has(v)) continue;
        hops.set(v, hops.get(u) + 1);
        prev.set(v, u);
        queue.push(v);
      }
    }
    if (memo.size >= 1024) memo.delete(memo.keys().next().value);
    const branch = { hops, prev };
    memo.set(id, branch);
    return branch;
  }

  function ancestors(id) {
    return valid(id) ? new Map(ascent(id).hops) : new Map();
  }

  function climb(prev, via) {
    const r = [via];
    for (let x = via; prev.has(x);) {
      x = prev.get(x);
      r.push(x);
    }
    return r;
  }

  function pair(idA, idB) {
    const out = {
      path:null, wup:null, lch:null, res:null, lin:null, distance:null,
      lcs:null, mica:null, route:[], depthA:null, depthB:null, depthL:null,
      icA:null, icB:null, icL:null, reason:'',
      via:null, lchNorm:null, maxDepth:null, maxDepthA:null, maxDepthB:null
    };
    if (!has(idA) || !has(idB)) {
      out.reason = '请选择两个有效的词义。';
      return out;
    }
    if (!valid(idA) || !valid(idB)) {
      out.reason = '形容词和副词没有可用于这些指标的上下位层级。请比较两个名词或两个动词。';
      return out;
    }
    const pos = rows[idA][1];
    if (pos !== rows[idB][1]) {
      out.reason = '名词与动词使用不同的上下位层级，请选择相同词性的词义。';
      return out;
    }
    const { depth } = meta;
    const D = meta.axes[pos].D;
    out.maxDepth = D;
    out.maxDepthA = depth[idA];
    out.maxDepthB = depth[idB];
    out.icA = ic(idA);
    out.icB = ic(idB);

    const a = ascent(idA), b = ascent(idB);
    let via = null, L = null, M = null;
    const cost = x => a.hops.get(x) + b.hops.get(x);
    // Each maximization is independent. Numeric IDs break otherwise equal ties.
    const deeper = (x, y) => depth[x] > depth[y] ||
      (depth[x] === depth[y] && (cost(x) < cost(y) || (cost(x) === cost(y) && x < y)));
    for (const x of a.hops.keys()) {
      if (!b.hops.has(x)) continue;
      if (via === null || cost(x) < cost(via) || (cost(x) === cost(via) && deeper(x, via))) via = x;
      if (L === null || deeper(x, L)) L = x;
      if (M === null || ic(x) > ic(M) || (ic(x) === ic(M) && deeper(x, M))) M = x;
    }
    if (via === null) {
      out.reason = '两者没有共同的上位概念，无法计算层级相似度。此处不添加虚拟根。';
      return out;
    }

    out.via = via;
    out.route = climb(a.prev, via).reverse().concat(climb(b.prev, via).slice(1));
    out.distance = cost(via);
    out.path = 1 / (out.distance + 1);
    out.lch = Math.log((2 * D) / (out.distance + 1));
    out.lchNorm = out.lch / Math.log(2 * D);
    out.lcs = L;
    out.depthL = depth[L];
    out.depthA = out.depthL + a.hops.get(L);
    out.depthB = out.depthL + b.hops.get(L);
    out.wup = 2 * out.depthL / (out.depthA + out.depthB);
    out.mica = M;
    out.icL = out.res = ic(M);
    const denom = out.icA + out.icB;
    out.lin = denom > 0 ? 2 * out.icL / denom : (idA === idB ? 1 : null);
    return out;
  }

  return { init, pair, ancestors };
})();
