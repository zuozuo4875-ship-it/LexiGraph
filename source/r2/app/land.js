// A small procedural landscape. Draw once into an off-screen canvas; no remote assets.
function landscape(){
 const cv=document.createElement('canvas'),ctx=cv.getContext('2d');cv.width=1200;cv.height=660;
 ctx.scale(3,3); let seed=23
 const rnd=()=>((seed=seed*16807%2147483647)/2147483647)
 function fill(col){ctx.fillStyle=col;ctx.fill()}
 function hill(fn,level,col,tall){
   let prev=0,row=[]
   for(let i=-5;i<=405;i+=1){prev=.88*prev+(rnd()-.5)*level;row.push(fn(i)+prev)}
   ctx.beginPath();ctx.moveTo(-6,224);row.forEach((y,i)=>ctx.lineTo(i-5,y));ctx.lineTo(405,226);fill(col)
   if(tall) for(let i=0;i<row.length;i+=1+Math.floor(rnd()*tall/8))pine(i-5,row[i]+1,tall*(.18+rnd()**2),col)
 }
 function pine(x,y,h,c){
   ctx.beginPath();ctx.moveTo(x,y-h)
   for(const d of [1,-1]){
     for(let i=2;i<23;i++){
       const a=d>0?i:24-i,b=h*a/25,w=d*b*(.13+rnd()*.09)
       ctx.lineTo(x+w,y-h+b);ctx.lineTo(x+w*.45,y-h+b*.94)
     }
     if(d>0){ctx.lineTo(x+1,y);ctx.lineTo(x-1,y)}
   }
   fill(c)
 }
 const bg=ctx.createLinearGradient(15,8,300,233);bg.addColorStop(0,'#eff6f5');bg.addColorStop(.65,'#e5f0ef');bg.addColorStop(1,'#ffefd9')
 ctx.fillStyle=bg;ctx.fillRect(0,0,400,220)
 ctx.beginPath();ctx.arc(305,85,30,0,Math.PI*2);fill('#f3b481')
 hill(x=>150-51*Math.exp(-(((x-320)/130)**2))+Math.sin(x*.078)*7+Math.cos(x*.21)*2,2.2,'#c5d8d4',0)
 hill(x=>149-35*Math.exp(-(((x-250)/66)**2))+Math.sin(x*.064)*5,2.3,'#aecaca',2)
 hill(x=>177-.28*(x-110)+14*Math.sin(x*.03),1.3,'#83afa9',7)
 hill(x=>184-.14*(x-140)+12*Math.sin(x*.037+3),1,'#598c87',15)
 hill(x=>204-.17*(x-76)+11*Math.sin(x*.034+1),.9,'#366f6e',20)
 hill(x=>223-.23*(x-155)+Math.sin(x*.028)*9,.8,'#235456',33)
 for(let i=0;i<32;i++){let x=284+rnd()*127;pine(x,228,30+(x-260)*rnd()*.62,'#173f45')}
 pine(388,226,145,'#173f45');pine(365,222,112,'#1d4345')
 const fog=ctx.createLinearGradient(0,90,264,168);fog.addColorStop(0,'#f0f7f6');fog.addColorStop(.38,'#f0f7f6df');fog.addColorStop(1,'#f0f7f600')
 ctx.fillStyle=fog;ctx.fillRect(0,0,400,220)
 for(const [x,y,s] of [[243,66,7],[264,54,4],[230,52,3.8]]){
    ctx.beginPath();ctx.moveTo(x-s,y-s*.5);ctx.quadraticCurveTo(x-s*.24,y-s*.45,x,y+s*.16);ctx.quadraticCurveTo(x+s*.11,y-s*.65,x+s,y-s*.79);ctx.strokeStyle='#445c62';ctx.lineWidth=1;ctx.stroke()
 }
 const img=ctx.getImageData(0,0,1200,660)
 for(let j=0;j<img.data.length;j+=4){let g=(rnd()-.5)*13;for(let k=0;k<3;k++)img.data[j+k]+=g}
 ctx.putImageData(img,0,0)
 return cv.toDataURL('image/jpeg',.91)
}
