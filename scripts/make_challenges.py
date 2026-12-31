"""Rebuild and validate 24 directed WordNet navigation puzzles, entirely offline."""
from collections import defaultdict, deque
import json
from pathlib import Path
import random
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from source.mathwn.cli import extract

# Each puzzle uses a specific sense. The route is discovered from the dataset.
STAGES = [
    ('森林来信','forest.n.01','oak.n.02','一片森林由许多成员组成。橡树属于哪一类成员？'),
    ('猫科近邻','lion.n.01','tiger.n.02','先寻找狮子与老虎共同所属的类别。'),
    ('晨间饮品','coffee.n.01','tea.n.01','从饮用的咖啡出发，想想两种饮品的共同上位词。'),
    ('雪中微粒','snow.n.02','water.n.01','观察积雪中较小的物质单位，再找它的构成物质。'),
    ('环日轨道','sun.n.01','earth.n.01','先找到包含太阳的天体系统，再找其中一颗行星。'),
    ('果篮搭档','apple.n.01','banana.n.02','本关的两个端点都指可食用的果实。'),
    ('从耳语到呐喊','whisper.v.01','shout.v.01','声音大小虽不同，两个动作都是说话的方式。'),
    ('深夜呼吸','snore.v.01','rest.v.05','先想想打鼾发生时，必然处于什么状态。'),
    ('犬猫之间','dog.n.01','cat.n.01','从驯养关系切入，留意家猫和猫的范围不同。'),
    ('弦外之音','guitar.n.01','violin.n.01','先找两种乐器的共同发声方式，再区分拉弦与拨弦。'),
    ('流入平湖','river.n.01','lake.n.01','从流水概念逐渐上溯，再寻找静止的水体。'),
    ('四条腿的秘密','chair.n.01','desk.n.01','两种家具共享支撑部件。尝试从部件跳到另一件家具。'),
    ('穿过早餐桌','bread.n.01','cheese.n.01','从烘焙制品入手，逐步扩大食物的分类范围。'),
    ('提速前行','walk.v.01','run.v.01','先考虑比走路更一般的移动行为，随后提高速度。'),
    ('舷窗之外','ship.n.01','airplane.n.01','船和飞机上都能看到的一种窗，是这条捷径的关键。'),
    ('齿轮与踏板','bicycle.n.01','airplane.n.01','有些控制部件需要用脚操作，它们也能连接不同的交通工具。'),
    ('高低之间','mountain.n.01','valley.n.01','在地质地貌的分类中，从隆起向低洼处移动。'),
    ('双翼微观','bee.n.01','butterfly.n.01','两者分属不同类群，先寻找它们共同的昆虫上位概念。'),
    ('心到脑的距离','heart.n.02','brain.n.01','先从器官找到所属系统，之后回到身体的另一部分。'),
    ('候鸟与冰原','sparrow.n.01','penguin.n.01','试着通过“科”这个分类层次，在两组鸟类之间移动。'),
    ('沿途换乘','train.n.01','car.n.01','可以从公共交通类别切入，再借助另一种交通工具的车身部件。'),
    ('餐盘迷宫','pizza.n.01','bread.n.01','先把比萨视为一道菜，通过整餐和其他食物寻找面包。'),
    ('深海相遇','whale.n.02','fish.n.01','鲸是水生哺乳动物。找找和其他水生脊椎动物共有的部位。'),
    ('花园尽头','rose.n.01','tulip.n.01','先从木本植物追溯至维管植物，再寻找球根类花卉。')
]
REL = {'@':'上位词','~':'下位词','@i':'实例所属类','~i':'具体实例',
       '%p':'组成部分','#p':'所属整体','%m':'包含成员','#m':'所属集合',
       '%s':'构成物质','#s':'构成的整体','*':'蕴含','>':'导致'}
# Short reading aids. Graph membership and definitions always come from the embedded WordNet.
GLOSS = dict(item.split('=',1) for item in """
solar_system.n.01=太阳系 sandwich.n.01=三明治 snore.v.01=打鼾 sleep.v.01=睡觉 rest.v.05=休息 whisper.v.01=低声说 talk.v.02=说话 shout.v.01=喊叫
snow.n.02=积雪 snowflake.n.01=雪花 lion.n.01=狮子 tiger.n.02=老虎 big_cat.n.01=大型猫科动物
beverage.n.01=饮料 edible_fruit.n.01=食用水果 domestic_cat.n.01=家猫 guitar.n.01=吉他
stringed_instrument.n.01=弦乐器 bowed_stringed_instrument.n.01=拉弦乐器 violin.n.01=小提琴
stream.n.01=溪流 body_of_water.n.01=水体 leg.n.03=家具腿 table.n.02=桌子 baked_goods.n.01=烘焙食品
food.n.02=食物 walk.v.01=步行 travel.v.01=移动 travel_rapidly.v.01=快速移动 ship.n.01=船舶
porthole.n.01=舷窗 fuselage.n.01=机身 pedal.n.02=踏板 accelerator.n.01=油门踏板
bicycle.n.01=自行车 natural_elevation.n.01=天然高地 geological_formation.n.01=地质构造 natural_depression.n.01=天然洼地
hymenopterous_insect.n.01=膜翅目昆虫 lepidopterous_insect.n.01=鳞翅目昆虫 heart.n.02=心脏
circulatory_system.n.01=循环系统 body.n.01=身体 head.n.01=头部 sparrow.n.01=麻雀
passeridae.n.01=雀科 bird_family.n.01=鸟类的科 spheniscidae.n.01=企鹅科
public_transport.n.01=公共交通工具 roof.n.02=车顶 pizza.n.01=比萨饼 dish.n.02=菜肴 meal.n.01=一餐
cetacean.n.01=鲸类 aquatic_mammal.n.01=水生哺乳动物 flipper.n.02=鳍状肢 aquatic_vertebrate.n.01=水生脊椎动物
rose.n.01=蔷薇 shrub.n.01=灌木 vascular_plant.n.01=维管植物 bulbous_plant.n.01=球根植物
liliaceous_plant.n.01=百合科植物 tulip.n.01=郁金香
""".split())

def generate(data):
    s = data['s']
    names = {r[0]:i for i,r in enumerate(s)}
    words = {}
    def key(i):
        name, pos, terms, gloss = s[i][:4]
        if name not in words:
            words[name] = {'word':terms[0], 'zh':GLOSS.get(name) or (data['z'][i] or [''])[0], 'def':gloss}
        return name
    adj = [[] for _ in s]
    rev = [[] for _ in s]
    for i,r in enumerate(s):
        for rel,j,src,dst in r[5]:
            if rel in REL and src == dst == -1 and i!=j:
                adj[i].append((rel,j));rev[j].append(i)
    def distances(t, graph, cutoff):
        dist={t:0}; q=deque([t])
        while q:
            x=q.popleft()
            if dist[x] >= cutoff: continue
            for y in graph[x]:
                if y not in dist:
                    dist[y]=dist[x]+1;q.append(y)
        return dist
    levels=[]
    for no,(name,ak,bk,clue) in enumerate(STAGES):
        a,b=names[ak],names[bk]
        dist=distances(b,rev,10)
        shortest=dist[a]
        tier=no//8
        assert (shortest == 2,shortest == 3,4<=shortest<=6)[tier],(name,shortest)
        limit=shortest+(tier<2)
        # Verify that no shorter path exists independently by forward BFS.
        frontier={a};seen={a}
        for depth in range(shortest):
            assert b not in frontier
            frontier={v for u in frontier for _,v in adj[u] if v not in seen}
            seen.update(frontier)
        assert b in frontier
        q=deque([(a,0)]);expanded=set();links={};gaps={};rng=random.Random(19411+no)
        while q:
            cur,step=q.popleft()
            if cur in expanded:continue
            expanded.add(cur);gaps[key(cur)]=dist.get(cur)
            if cur==b or dist.get(cur,99)+step>limit:continue
            preferred={'heart.n.02':'circulatory_system.n.01','circulatory_system.n.01':'body.n.01',
                       'body.n.01':'head.n.01','dish.n.02':'meal.n.01','meal.n.01':'sandwich.n.01'}
            eligible=sorted(adj[cur],key=lambda edge:(dist.get(edge[1],99),
                s[edge[1]][0] != preferred.get(s[cur][0]),list(REL).index(edge[0]),s[edge[1]][0]))
            best=eligible[0];assert dist[best[1]]==dist[cur]-1
            # Decoys are genuine adjacent synsets with a preference for legible labels.
            ks=[best];rng.shuffle(eligible)
            eligible.sort(key=lambda edge:(
                 edge[1]==a,dist.get(edge[1],99)<dist[cur],
                 len(s[edge[1]][2][0])>16,
                 not (data['z'][edge[1]] or s[edge[1]][0] in GLOSS)))
            for relation,neighbor in eligible:
                if len(ks)>=3+(tier>0):break
                if all(x[1]!=neighbor for x in ks):ks.append((relation,neighbor))
            rng.shuffle(ks)
            links[key(cur)]=[[p,key(j)] for p,j in ks]
            for p,j in ks:
                assert [p,j,-1,-1] in s[cur][5]
                q.append((j,step+1))
        solution=[ak]
        while solution[-1]!=bk:
            last=solution[-1]
            assert any(gaps[v]==gaps[last]-1 for _,v in links[last])
            solution.append(next(v for _,v in links[last] if gaps[v]==gaps[last]-1))
        assert len(solution)==shortest+1
        levels.append({'name':name,'tier':tier,'start':ak,'end':bk,'clue':clue,
                       'limit':limit,'solution':solution,'links':links,'dist':gaps})
    return {'version':1,'source':'Princeton WordNet 3.0','relations':REL,'words':words,'levels':levels}

if __name__=='__main__':
    data=generate(extract(ROOT / 'LexiGraph-Research.html'))
    target=ROOT/'web'/'challenges.json'
    target.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    print(len(data['levels']),'puzzles verified;',len(data['words']),'unique senses;',target.stat().st_size,'bytes')
