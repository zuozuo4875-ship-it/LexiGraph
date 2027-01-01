// The static build exports the same Sim object used in LexiGraph-Research.html.
import {Sim} from './sim.js'

const stop = new Set((
  'a an and are as at be been being both but by can could did do does doing each '+
  'for from had has have having he her here hers him his how i if in into is it its '+
  'may me might more most much my near of on one or other our ours out over own '+
  'please she should so some than that the their them then there these they this '+
  'those through to under up upon us very was we were what when where which while '+
  'who whom whose why will with would you your yours someone somebody something '+
  'such etc especially usually often used using also any all'
).split(' '))
const taxonomy = new Set(['@','@i','~','~i'])
const structure = new Set([...taxonomy,'%m','#m','%p','#p','%s','#s'])
const semantic = new Set([...structure,'&','*','>'])
const suffixes = [['ies','y'],['ied','y'],['ing',''],['ing','e'],['ed',''],['ed','e'],['es',''],['s','']]
const normalize = word => word.trim().toLowerCase().replace(/[_\s]+/g,' ').replace(/[‘’]/g,"'")
const posOf = row => row[1] === 's' ? 'a' : row[1]
const get = (object,key) => Object.hasOwn(object,key) ? object[key] : undefined

function string(value, limit=120) {
  if (typeof value !== 'string' || value.length > 2*limit || [...value].length > limit || !value.trim())
    throw Error('请检查输入内容及长度')
  return value.trim()
}

function choice(value, allowed) {
  if (!allowed.includes(value)) throw Error('未知的参数选项')
  return value
}

function number(value, minimum, maximum, integer=false) {
  if (!Number.isFinite(value) || value < minimum || value > maximum || (integer && !Number.isInteger(value)))
    throw Error('数值超出允许范围')
  return value
}

function memoize(maxSize, compute) {
  const cache = new Map()
  return key => {
    let result
    if (cache.has(key)) {
      result = cache.get(key)
      cache.delete(key)
    } else {
      result = compute(key)
      if (cache.size >= maxSize) cache.delete(cache.keys().next().value)
    }
    cache.set(key,result)
    return result
  }
}

// Compensated summation for the small positive contributions and residuals.
function sum(numbers) {
  let total = 0, low = 0
  for (const n of numbers) {
    const t = total + n
    low += total >= n ? (total-t)+n : (n-t)+total
    total = t
  }
  return total + low
}

function contextEngine({s, w, ex={}, z=[]}) {
  const base = memoize(8192, token => {
    if (token.endsWith("'s")) token = token.slice(0,-2)
    if (Object.hasOwn(w,token)) return token
    for (const candidate of get(ex,token) || []) {
      if (Object.hasOwn(w,candidate)) return candidate
    }
    for (const [ending,replacement] of suffixes) {
      if (token.length <= ending.length+1 || !token.endsWith(ending)) continue
      const stem = token.slice(0,-ending.length) + replacement
      if (Object.hasOwn(w,stem)) return stem
      if ((ending === 'ing' || ending === 'ed') && stem.at(-2) === stem.at(-1) &&
          Object.hasOwn(w,stem.slice(0,-1))) return stem.slice(0,-1)
    }
    return token
  })

  function terms(text) {
    const words = text.toLowerCase().replace(/’/g,"'").match(/[a-z]+(?:'[a-z]+)?/g) || []
    return words.map(base).filter(t => t.length > 1 && !stop.has(t) && !t.includes(' '))
  }

  const profile = memoize(128, id => {
    const result = new Map()
    function collect(text, weight, source, synset, relation='') {
      for (const term of terms(text)) {
        if (!result.has(term) || weight > result.get(term).weight)
          result.set(term,{term,weight,source,synset,relation})
      }
    }
    const [name,,lemmas,gloss,examples,edges] = s[id]
    collect(lemmas.join(' '),1.25,'lemma',name)
    collect(gloss,1,'gloss',name)
    collect(examples.join(' '),0.8,'example',name)
    for (const [relation,j,src,dst] of edges) {
      if (!semantic.has(relation) || src !== -1 || dst !== -1) continue
      const [neighbor,,labels,definition] = s[j]
      collect(labels.join(' '),0.45,'neighbor_lemma',neighbor,relation)
      collect(definition,0.20,'neighbor_gloss',neighbor,relation)
    }
    return result
  })

  return (word,text,pos) => {
    const target = word.toLowerCase().replace(/_/g,' ').replace(/’/g,"'").trim().replace(/\s+/g,' ')
    const lemma = Object.hasOwn(w,target) ? target : base(target)
    const ids = (get(w,lemma) || []).filter(i => !pos || posOf(s[i]) === pos)
    const excluded = new Set(terms(target+' '+lemma))
    const tokens = [...new Set(terms(text).filter(t => !excluded.has(t)))]
    const answer = {target,lemma,text,pos,tokens,results:[],prediction:null,baseline:ids.length?s[ids[0]][0]:null,
      abstain:true,reason:'',tied:[],margin:null}
    if (!ids.length) {
      answer.reason = '未找到该英文词或指定词性，请检查拼写或尝试原形。'
      return answer
    }

    const profiles = ids.map(profile)
    const frequency = new Map(tokens.map(t => [t,profiles.reduce((n,p) => n+Number(p.has(t)),0)]))
    const results = answer.results
    ids.forEach((id,i) => {
      const [synset,,lemmas,gloss,examples] = s[id]
      const evidence = []
      for (const t of tokens) {
        const hit = profiles[i].get(t)
        if (!hit) continue
        const df = frequency.get(t), idf = 1 + Math.log((1+ids.length)/(1+df))
        evidence.push({...hit,df,idf,contribution:hit.weight*idf})
      }
      evidence.sort((a,b) => b.contribution-a.contribution)
      results.push({synset,pos:posOf(s[id]),lemmas,gloss,examples,index:i+1,evidence,
        zh:(z[id]||[]).slice(0,2).join(' · '),score:sum(evidence.map(e => e.contribution)),
        overlap:evidence.map(e => e.term)})
    })
    results.sort((a,b) => b.score-a.score)
    const best = results[0].score
    if (best === 0) {
      answer.reason = '未找到可区分词义的重合词，保留首义作为基线，不强行预测。'
      return answer
    }
    const top = results.filter(r => Math.abs(r.score-best) <= 1e-12)
    if (top.length > 1) {
      top.sort((a,b) => a.index-b.index)
      results.splice(0,top.length,...top)
      answer.tied = top.map(r => r.synset)
      answer.reason = '最高分并列，按 WordNet 词义顺序选择最前的一项。'
    }
    answer.prediction = results[0].synset
    answer.abstain = false
    if (results.length > 1) answer.margin = top.length > 1 ? 0 : best-results[1].score
    return answer
  }
}

function diffuse({s,z}, start, body) {
  const {family='all',depth=2,restart=0.25,limit=750} = body
  choice(family,['all','taxonomy','structure'])
  number(depth,1,4,true)
  number(restart,0.05,0.9)
  number(limit,2,2500,true)
  const filter = family === 'all' ? null : family === 'taxonomy' ? taxonomy : structure
  function neighbors(id) {
    const arcs = new Map()
    for (const [key,v] of s[id][5]) {
      if (id !== v && (!filter || filter.has(key)) && !arcs.has(v)) arcs.set(v,key)
    }
    return arcs
  }

  // BFS uses stable WordNet IDs at the cut, then induces all remaining edges.
  const ids = [start], index = new Map([[start,0]]), dist = [0], pred = []
  let capped = false
  for (let u=0; u<ids.length && !capped; u++) {
    if (dist[u] >= depth) continue
    const arcs = neighbors(ids[u])
    for (const id of [...arcs.keys()].sort((x,y) => x-y)) {
      if (index.has(id)) continue
      if (ids.length >= limit) {
        capped = true
        break
      }
      pred[ids.length] = [u,arcs.get(id)]
      index.set(id,ids.length)
      dist.push(dist[u]+1)
      ids.push(id)
    }
  }
  const graph = ids.map(id => [...neighbors(id).keys()].filter(v => index.has(v)).map(v => index.get(v)))
  let p = new Float64Array(ids.length), next = new Float64Array(ids.length)
  p[0] = 1
  const trace = [], residuals = new Float64Array(ids.length)
  for (let round=0; round<250; round++) {
    next.fill(0)
    next[0] = restart
    for (let u=0; u<ids.length; u++) {
      const links = graph[u]
      if (!links.length) next[0] += (1-restart)*p[u]
      else {
        const weight = (1-restart)*p[u]/links.length
        for (const v of links) next[v] += weight
      }
    }
    for (let u=0; u<ids.length; u++) residuals[u] = Math.abs(p[u]-next[u])
    trace.push(sum(residuals))
    const previous = p
    p = next
    next = previous
    if (trace.at(-1) < 1e-10) break
  }
  function describe(i) {
    const id = ids[i], [synset,,lemmas,gloss] = s[id]
    const path = [synset], pointers = []
    for (let j=i; j!==0;) {
      pointers.push(pred[j][1])
      j = pred[j][0]
      path.push(s[ids[j]][0])
    }
    return {synset,word:lemmas[0],zh:z[id]?.[0]||'',gloss,hops:dist[i],out_degree:graph[i].length,
      score:p[i],path:path.reverse(),pointers:pointers.reverse()}
  }
  const order = ids.map((_,i) => i).slice(1)
  order.sort((a,b) => p[b]-p[a] || dist[a]-dist[b] || ids[a]-ids[b])
  return {seed:describe(0),family,depth,restart,limit,capped,nodes:ids.length,
    edges:graph.reduce((total,a) => total+a.length,0),dangling:graph.filter(a => !a.length).length,
    mass:sum(p),iterations:trace.length,converged:trace.at(-1)<1e-10,trace,
    results:order.slice(0,50).map(describe)}
}

export function makeEngine(data) {
  const {s,w,z,extra} = data
  const predict = contextEngine(data)
  let synsets, chinese, tagged, dictionaryIndex
  function dictionarySenses(word,dict) {
    const name=normalize(word)
    if(!dict||!/[一-鿿]/.test(name))return lookup(word)
    if(!dictionaryIndex){
      dictionaryIndex=new Map()
      dict.z.forEach((labels,i)=>{
        for(const label of labels)dictionaryIndex.set(normalize(label),[i])
      })
      for(const [label,ids] of Object.entries(dict.preferred))dictionaryIndex.set(label,ids)
    }
    return dictionaryIndex.get(name)||[]
  }
  function lookup(word) {
    const key = word.toLowerCase(), normalized = normalize(word)
    if (/\.[nvars]\.\d+$/.test(key)) {
      if (!synsets) {
        synsets = new Map()
        s.forEach((r,i) => synsets.set(r[0].toLowerCase(),i))
      }
      if (synsets.has(key)) return [synsets.get(key)]
    }
    if (!chinese) {
      chinese = new Map()
      z.forEach((labels,i) => {
        for (const label of labels || []) {
          const alias = normalize(label)
          if (!chinese.has(alias)) chinese.set(alias,[])
          chinese.get(alias).push(i)
        }
      })
    }
    return chinese.get(normalized) || get(w,normalized) || []
  }

  function pair({a,b,ic='intrinsic',policy='first'},pos) {
    choice(ic,['intrinsic','tagged'])
    choice(policy,['first','max'])
    const word1 = string(a), word2 = string(b)
    const out = {word1,word2,ic,policy,pos,score:null,reason:''}
    const reject = reason => ({...out,reason})
    const resolve = word => {
      const ids = lookup(word)
      if (!ids.length) return []
      const wanted = pos || posOf(s[ids[0]])
      const options = ids.filter(i => posOf(s[i]) === wanted)
      return policy === 'max' && Object.hasOwn(w,normalize(word)) ? options : options.slice(0,1)
    }
    const left = resolve(word1), right = resolve(word2)
    if (!left.length || !right.length) return reject('not_found')
    out.synset1 = s[left[0]][0]
    out.synset2 = s[right[0]][0]
    if (posOf(s[left[0]]) !== posOf(s[right[0]])) return reject('different_pos')
    out.pos = posOf(s[left[0]])
    if (!['n','v'].includes(out.pos)) return reject('unsupported_pos')
    if (ic === 'tagged') {
      tagged ??= Float64Array.from(extra.mass,(mass,i) => mass ? Math.log(extra.total[s[i][1]]/mass) : 0)
      Sim.init(s,{...extra.taxonomy,ic:tagged})
    } else Sim.init(s,extra.taxonomy)
    let best = -1
    for (const i of left) for (const j of right) {
      const score = Sim.pair(i,j)
      if (score.reason || (score.lin ?? 1) <= best) continue
      best = score.lin ?? 1
      // The CLI uses synset names instead of the graph renderer's integer IDs.
      const {maxDepthA,maxDepthB,route,via,lcs,mica,...metrics} = score
      Object.assign(out,metrics,{lin:best,synset1:s[i][0],synset2:s[j][0],via:s[via][0],
        lcs:s[lcs][0],mica:s[mica][0],route:route.map(v => s[v][0])})
    }
    return best >= 0 ? out : reject('disconnected')
  }

  return (path,body={},dict=data.dict) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('需要 JSON 对象')
    if (path === 'diffusion') {
      const [id] = lookup(string(body.word))
      if (id === undefined) throw Error('未找到对应词义，请先选择词义编号')
      return diffuse(data,id,body)
    }
    const {pos=''} = body
    choice(pos,['','n','v','a','r'])
    if (path === 'context') return predict(string(body.target,80),string(body.text,1800),pos)
    if (path === 'pair') return pair(body,pos)
    if (path === 'senses') {
      const word = string(body.word)
      const items = dictionarySenses(word,dict).filter(i => !pos || posOf(s[i]) === pos).map(i => {
        const [synset,,lemmas,gloss,examples,edges] = s[i]
        const entry={synset,pos:posOf(s[i]),lemmas,gloss,examples,zh:dict?.z[i]||z[i]||[],degree:edges.length}
        if(dict){
          entry.headword=lemmas.find(k=>normalize(k)===normalize(word))||dict.heads[i]||lemmas[0]
          entry.gloss_zh=dict.definitions[i]
          entry.source_zh=dict.sources[dict.origin[i]]
          entry.examples_zh=dict.examples[i]||[]
          entry.phonetic=get(dict.ipa,normalize(entry.headword))||''
        }
        return entry
      })
      return {word,items}
    }
    throw Error('未找到资源')
  }
}
