// Run node tests/pages_engine.mjs [python executable] from the project root.
// Use only the standard libraries. Check the actual payload, never evaluate the HTML.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {gunzipSync} from 'node:zlib'

const python = process.argv[2] || 'python'
const read = path => readFile(path,'utf8')
const html = await read('LexiGraph-Research.html')
const encoded = html.split('id="payload">')[1].split('</script>')[0]
const data = JSON.parse(gunzipSync(Buffer.from(encoded,'base64')).toString('utf8'))
data.dict=JSON.parse(gunzipSync(Buffer.from(html.split('id="lexiconZh">')[1].split('</script>')[0],'base64')))

// Package the shared similarity module exactly as in the Pages build.
const dir = await mkdtemp(join(tmpdir(),'lexigraph-js-'))
let engine
try {
  await writeFile(join(dir,'package.json'),'{"type":"module"}')
  await writeFile(join(dir,'sim.js'),await read('source/mathwn/sim.js')+'\nexport {Sim}\n')
  await writeFile(join(dir,'engine.js'),await read('pages/engine.js'))
  const {makeEngine} = await import(pathToFileURL(join(dir,'engine.js')).href)
  engine = makeEngine(data)
} finally {
  await rm(dir,{recursive:true,force:true})
}

const requests = []
for (const {target,text,pos} of JSON.parse(await read('examples/context_cases.json'))) {
  requests.push(['context',{target,text,pos}])
}
for (const [target,text,pos] of [
  [' Misspellingsxyz ','The river and the stream.','n'],
  ['The','someone said something',''],
  ['BANKS','Banks, MONEY money!','n'],
  ['bank','the bank and the bank','n'],
  ['fly','the birds were flying over a mountain pass.','v'],
  ['cut','He cut Larry’s hair, and cut up a paper.',''],
  ['file','A file was saved on the disk.','n'],
  ['belong_to','These shoes belong to him.','v'],
  ['constructor','constructor prototype','n'],
  ['__proto__','Nothing to see here.','']
]) requests.push(['context',{target,text,pos}])
for (const [word,pos=''] of [['bank'],['银行'],['冰淇淋'],['wet','a'],['dog.n.01'],['DOG.N.01'],
  ['ice_cream'],['aeroplane','v'],['constructor'],['__proto__']]) requests.push(['senses',{word,pos}])
for (const body of [
  {word:'forest.n.01'},
  {word:'bank',family:'structure',depth:3,restart:0.4,limit:250},
  {word:'森林',family:'taxonomy',depth:1,restart:0.05},
  {word:'dog.n.01',family:'all',depth:4,restart:0.05,limit:2500},
  {word:'dry',family:'taxonomy',depth:1,limit:2},
  {word:'crane',depth:4,limit:2},
  {word:'run',depth:2,restart:0.9}
]) requests.push(['diffusion',body])
for (const ic of ['intrinsic','tagged']) for (const policy of ['first','max']) {
  for (const [a,b,pos] of data.extra.gold) requests.push(['pair',{a,b,pos,policy,ic}])
  for (const [a,b] of [['dog.n.01','cat.n.01'],['run.v.01','bank.n.01'],['??','bank'],
    ['entity.n.01','entity.n.01'],['汽车','卡车']]) requests.push(['pair',{a,b,policy,ic}])
}
const failures = [
  ['context',{target:'',text:'money'}],
  ['context',{target:'bank',text:'x'.repeat(1801)}],
  ['senses',{word:'bank',pos:'noun'}],
  ['diffusion',{word:'unavailablexyz'}],
  ['diffusion',{word:'dog',limit:150.5}],
  ['diffusion',{word:'forest',restart:false}],
  ['diffusion',{word:'forest',family:'other'}],
  ['pair',{a:'dog',b:'cat',policy:'all'}]
]
requests.push(...failures)

const reference = spawnSync(python,['-B','-c',[
  'import json, sys',
  'from server.service import Service',
  'service = Service()',
  'for path, request in json.load(sys.stdin):',
  '    try: result = service.call(path, request)',
  '    except ValueError as e: result = {"error": str(e)}',
  '    print(json.dumps(result, allow_nan=False))',
].join('\n')],{
  env:{...process.env,PYTHONUTF8:'1'}, encoding:'utf8', input:JSON.stringify(requests),
  maxBuffer:64*1024*1024, windowsHide:true
})
assert.equal(reference.status,0,reference.stderr || reference.error?.message)
const rows = reference.stdout.trim().split(/\r?\n/)
assert.equal(rows.length,requests.length)

function compare(a,b,path) {
  if (typeof b === 'number') {
    assert.ok(typeof a === 'number' && Math.abs(a-b)<=1e-12*Math.max(1,Math.abs(b)),path+' '+a+' != '+b)
  } else if (b !== null && typeof b === 'object') {
    assert.equal(Array.isArray(a),Array.isArray(b),path)
    assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path)
    for (const key of Object.keys(b)) compare(a[key],b[key],path+'.'+key)
  } else assert.equal(a,b,path)
}
requests.forEach(([path,body],i) => {
  let answer
  try { answer = engine(path,body) }
  catch (error) { answer = {error:error.message} }
  const expected = JSON.parse(rows[i])
  if (i < requests.length-failures.length) assert.ok(!expected.error,JSON.stringify(body))
  compare(answer,expected,path+' #'+i+' '+JSON.stringify(body))
})
console.log('PASS static engine vs Python service, '+requests.length+' full responses including four SimLex-999 configurations')
