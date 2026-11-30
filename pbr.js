/* AURUM — PBR toolkit: procedural albedo / normal / roughness maps and manufactured-part geometry (rounded boxes, tapered legs). */
(function(){
const T=THREE;
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const rng=(s=1)=>()=>{s=(s*16807)%2147483647;return s/2147483647;};
function normalFromHeight(src,str){
 const w=src.width,h=src.height,d=src.getContext('2d').getImageData(0,0,w,h).data,out=mk(w,h),o=out.getContext('2d'),od=o.createImageData(w,h);
 const H=(x,y)=>d[(((y+h)%h)*w+((x+w)%w))*4]/255;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const dx=(H(x+1,y)-H(x-1,y))*str,dy=(H(x,y+1)-H(x,y-1))*str,l=Math.sqrt(dx*dx+dy*dy+1),i=(y*w+x)*4;
  od.data[i]=(-dx/l*.5+.5)*255;od.data[i+1]=(dy/l*.5+.5)*255;od.data[i+2]=(1/l*.5+.5)*255;od.data[i+3]=255;}
 o.putImageData(od,0,0);return out;}
const texOf=(c,srgb)=>{const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;if(srgb)t.encoding=T.sRGBEncoding;return t;};
const cache={};
const GEN={
 wood(){const w=512,h=256,a=mk(w,h),g=a.getContext('2d'),hh=mk(w,h),hg=hh.getContext('2d'),r=rng(11);
  g.fillStyle='#d8d8d8';g.fillRect(0,0,w,h);hg.fillStyle='#808080';hg.fillRect(0,0,w,h);
  for(let i=0;i<7;i++){const y=r()*h,t=18+r()*40,gr=g.createLinearGradient(0,y-t,0,y+t);gr.addColorStop(0,'rgba(120,120,120,0)');gr.addColorStop(.5,'rgba(120,120,120,'+(.05+r()*.06)+')');gr.addColorStop(1,'rgba(120,120,120,0)');g.fillStyle=gr;g.fillRect(0,y-t,w,t*2);}
  for(let i=0;i<420;i++){const y=r()*h,l=60+r()*380,x=r()*w,al=.025+r()*.09,wob=r()*3,th=.5+r()*1.6;
   g.strokeStyle='rgba(70,70,70,'+al+')';g.lineWidth=th;g.beginPath();g.moveTo(x,y);for(let k=1;k<=12;k++)g.lineTo(x+l*k/12,y+Math.sin(k*.8+i)*wob);g.stroke();
   hg.strokeStyle='rgba(30,30,30,'+al*1.6+')';hg.lineWidth=th;hg.beginPath();hg.moveTo(x,y);for(let k=1;k<=12;k++)hg.lineTo(x+l*k/12,y+Math.sin(k*.8+i)*wob);hg.stroke();}
  for(let i=0;i<0;i++){const x=r()*w,y=r()*h;for(let k=7;k>0;k--){g.strokeStyle='rgba(60,60,60,'+(.05+k*.03)+')';g.lineWidth=1.3;g.beginPath();g.ellipse(x,y,k*5,k*2.3,0,0,6.3);g.stroke();hg.strokeStyle='rgba(20,20,20,.5)';hg.beginPath();hg.ellipse(x,y,k*5,k*2.3,0,0,6.3);hg.stroke();}}
  return {map:texOf(a,true),normal:texOf(normalFromHeight(hh,1.4))};},
 fabric(){const n=64,a=mk(n,n),g=a.getContext('2d'),hh=mk(n,n),hg=hh.getContext('2d'),r=rng(5),c=n/16;
  g.fillStyle='#e6e6e6';g.fillRect(0,0,n,n);hg.fillStyle='#404040';hg.fillRect(0,0,n,n);
  for(let j=0;j<16;j++)for(let i=0;i<16;i++){const over=(i+j)%2===0,sh=214+r()*28;
   g.fillStyle='rgb('+sh+','+sh+','+sh+')';hg.fillStyle=over?'#d8d8d8':'#707070';
   if(over){g.fillRect(i*c,j*c+.5,c,c-1);hg.fillRect(i*c,j*c+.5,c,c-1);}else{g.fillRect(i*c+.5,j*c,c-1,c);hg.fillRect(i*c+.5,j*c,c-1,c);}}
  return {map:texOf(a,true),normal:texOf(normalFromHeight(hh,1.8))};},
 leather(){const n=128,a=mk(n,n),g=a.getContext('2d'),hh=mk(n,n),hg=hh.getContext('2d'),r=rng(9);
  g.fillStyle='#d4d4d4';g.fillRect(0,0,n,n);hg.fillStyle='#707070';hg.fillRect(0,0,n,n);
  for(let i=0;i<420;i++){const x=r()*n,y=r()*n,rr=3+r()*4;for(const [dx,dy] of [[0,0],[-n,0],[n,0],[0,-n],[0,n]]){const gr=hg.createRadialGradient(x+dx,y+dy,0,x+dx,y+dy,rr);gr.addColorStop(0,'rgba(210,210,210,.9)');gr.addColorStop(1,'rgba(40,40,40,0)');hg.fillStyle=gr;hg.fillRect(x+dx-rr,y+dy-rr,rr*2,rr*2);}}
  for(let i=0;i<500;i++){g.fillStyle='rgba(90,90,90,'+r()*.12+')';g.fillRect(r()*n,r()*n,2,2);}
  return {map:texOf(a,true),normal:texOf(normalFromHeight(hh,2.6))};},
 plaster(){const n=128,hh=mk(n,n),hg=hh.getContext('2d'),r=rng(3);hg.fillStyle='#808080';hg.fillRect(0,0,n,n);
  for(let i=0;i<2600;i++){const v=100+r()*60|0;hg.fillStyle='rgb('+v+','+v+','+v+')';hg.fillRect(r()*n,r()*n,1+r()*2,1+r()*2);}
  return {normal:texOf(normalFromHeight(hh,1.4))};},
 brushed(){const w=128,h=128,a=mk(w,h),g=a.getContext('2d'),r=rng(7);g.fillStyle='#888';g.fillRect(0,0,w,h);
  for(let i=0;i<900;i++){const v=100+r()*90|0;g.strokeStyle='rgba('+v+','+v+','+v+','+(.15+r()*.3)+')';g.lineWidth=.6;g.beginPath();const y=r()*h;g.moveTo(0,y);g.lineTo(w,y+r()*1.2-.6);g.stroke();}
  return {rough:texOf(a,false)};}
};
const KINDS={
 wood:{r:.52,m:0,tex:'wood',tile:1.1,ns:.55},
 fabric:{r:.96,m:0,tex:'fabric',tile:.16,ns:.6},
 leather:{r:.48,m:0,tex:'leather',tile:.4,ns:.9},
 steel:{r:.3,m:1,tex:'brushed',tile:.6,e:1.2},
 chrome:{r:.07,m:1,e:1.4},
 brass:{r:.28,m:1,e:1.2},
 ceramic:{r:.1,m:0,e:1.1},
 stone:{r:.16,m:0,e:1,marble:1},
 paint:{r:.78,m:0},
 plaster:{r:.92,m:0,tex:'plaster',tile:1.6,ns:.3},
 plastic:{r:.42,m:0},
 rubber:{r:.85,m:0},
 glassy:{r:.05,m:0,e:1.5}
};
function tex(kind){const K=KINDS[kind];if(!K||!K.tex)return {};return cache[K.tex]||(cache[K.tex]=GEN[K.tex]());}
/* rounded box: extruded rounded rectangle with bevelled faces */
const rb={};
function rbGeo(w,h,d,r){
 r=Math.max(.002,Math.min(r,w/2-.001,h/2-.001,d/2-.001));const key=[w,h,d,r].map(v=>v.toFixed(3)).join('|');if(rb[key])return rb[key];
 const bev=Math.min(r*.85,d/2-.0005),cw=w-2*bev,ch=h-2*bev;let g;
 if(cw<=.002||ch<=.002||d-2*bev<=.0005){g=new T.BoxGeometry(w,h,d);}
 else{const rr=Math.max(.001,r-bev*.5),x=-cw/2,y=-ch/2,s=new T.Shape();
  s.moveTo(x+rr,y);s.lineTo(x+cw-rr,y);s.quadraticCurveTo(x+cw,y,x+cw,y+rr);s.lineTo(x+cw,y+ch-rr);s.quadraticCurveTo(x+cw,y+ch,x+cw-rr,y+ch);s.lineTo(x+rr,y+ch);s.quadraticCurveTo(x,y+ch,x,y+ch-rr);s.lineTo(x,y+rr);s.quadraticCurveTo(x,y,x+rr,y);
  g=new T.ExtrudeGeometry(s,{depth:d-2*bev,bevelEnabled:true,bevelThickness:bev,bevelSize:bev,bevelSegments:2,curveSegments:3});g.translate(0,0,-(d-2*bev)/2);}
 g.computeVertexNormals&&0;return rb[key]=g;}
const tc={};
function tcyl(r0,r1,h,seg){const k=[r0,r1,h,seg].join('|');return tc[k]||(tc[k]=new T.CylinderGeometry(r1,r0,h,seg||12));}
AURUM.PBR={KINDS,tex,rbGeo,tcyl,normalFromHeight};
})();
