/* AURUM — cinematic hero: a procedurally rendered luxury bungalow at dusk, with a slow camera glide. */
(function(){
function startHero(host){
 if(!window.THREE)return null;
 const T=THREE;let r;
 try{r=new T.WebGLRenderer({antialias:true,alpha:false});}catch(e){host.classList.add('hero-fallback');return null;}
 const mobile=matchMedia('(pointer:coarse)').matches||innerWidth<700;
 r.setPixelRatio(Math.min(devicePixelRatio||1,mobile?1.25:1.5));r.outputEncoding=T.sRGBEncoding;host.appendChild(r.domElement);r.domElement.className='hero-canvas';
 const sc=new T.Scene(),cam=new T.PerspectiveCamera(42,1,.1,600);
 sc.fog=new T.FogExp2('#2a1d2a',.0095);
 // sky
 const sky=new T.Mesh(new T.SphereGeometry(400,24,16),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,
  uniforms:{},vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 p;void main(){float h=normalize(p).y;vec3 low=vec3(.98,.55,.30),mid=vec3(.36,.22,.40),top=vec3(.03,.04,.10);vec3 c=mix(low,mid,smoothstep(-.02,.22,h));c=mix(c,top,smoothstep(.2,.8,h));gl_FragColor=vec4(c,1.);}'}));
 sc.add(sky);
 const M=(c,o)=>new T.MeshStandardMaterial(Object.assign({color:c,roughness:.8,metalness:.05},o||{}));
 const B=(w,h,d,x,y,z,mat)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);sc.add(m);return m;};
 // ground
 const gt=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');g.fillStyle='#1f2a1c';g.fillRect(0,0,128,128);for(let i=0;i<1500;i++){g.fillStyle=`rgba(${60+Math.random()*50|0},${80+Math.random()*60|0},${40},${Math.random()*.25})`;g.fillRect(Math.random()*128,Math.random()*128,2,2);}const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(60,60);return t;})();
 const ground=new T.Mesh(new T.PlaneGeometry(500,500),new T.MeshStandardMaterial({map:gt,roughness:1}));ground.rotation.x=-Math.PI/2;sc.add(ground);
 const stone=M('#2c2a29',{roughness:.6}),plaster=M('#d8cdbb',{roughness:.9}),wood=M('#7a5434',{roughness:.7}),gold=M('#D4AF70',{metalness:.7,roughness:.35,emissive:'#3a2a10'}),char=M('#161618',{roughness:.5,metalness:.3});
 const glass=new T.MeshStandardMaterial({color:'#ffd9a0',emissive:'#ff9f3a',emissiveIntensity:1.15,roughness:.2});
 const glass2=new T.MeshStandardMaterial({color:'#ffe7bd',emissive:'#ffb85c',emissiveIntensity:.95,roughness:.2});
 // house
 B(34,.4,17,0,.2,1,stone);
 B(11,3.5,9,-10.5,2.15,0,plaster);B(11,3.5,9,10.5,2.15,0,plaster);B(5,4.8,8,0,2.8,-.4,M('#3a2b20',{roughness:.7}));
 // glazing
 B(8.6,2.7,.12,-10.5,2.0,4.55,glass);B(8.6,2.7,.12,10.5,2.0,4.55,glass2);B(2.4,3.6,.1,0,2.3,3.66,glass);
 for(let i=-4;i<=4;i++){B(.07,2.8,.18,-10.5+i*1.07,2.0,4.6,char);B(.07,2.8,.18,10.5+i*1.07,2.0,4.6,char);}
 B(8.8,.07,.2,-10.5,3.38,4.6,char);B(8.8,.07,.2,10.5,3.38,4.6,char);
 // timber fins at entrance
 for(let i=0;i<9;i++)B(.12,4.8,.4,-2.6+i*.65,2.8,3.9,wood);
 // roofs
 B(14,.35,12.5,-10.5,4.05,.8,char);B(14,.08,12.5,-10.5,4.25,.8,gold);B(14,.35,12.5,10.5,4.05,.8,char);B(14,.08,12.5,10.5,4.25,.8,gold);B(9,.4,11,0,5.4,.8,char);B(9,.07,11,0,5.62,.8,gold);
 // columns
 for(let i=-6;i<=6;i+=3){if(Math.abs(i)<3)continue;B(.28,3.6,.28,i*3.1,2.2,6.9,M('#c9bfae'));}
 // interior glow (warm point lights)
 const glow=[[-10.5,2.2,2],[10.5,2.2,2],[0,2.6,2.2]].map(p=>{const l=new T.PointLight('#ffb25e',2.0,16,1.6);l.position.set(...p);sc.add(l);return l;});
 // pool
 B(13,.25,7.5,7,.12,11,M('#8e857a'));B(11.6,.2,6.2,7,.2,11,new T.MeshStandardMaterial({color:'#38c3e0',emissive:'#0f8aa8',emissiveIntensity:.9,roughness:.1,metalness:.2}));
 const poolL=new T.PointLight('#38c3e0',1.4,14,1.6);poolL.position.set(7,1.2,11);sc.add(poolL);
 for(let i=0;i<3;i++){B(.8,.2,2,2.2+i*2.2,.4,15.5,M('#e8e2d5'));B(.8,.35,.5,2.2+i*2.2,.5,14.7,M('#e8e2d5'));}
 // lit path & garden
 for(let i=0;i<22;i++)B(2.2,.05,.9,0,.43,8+i*1.6,M('#2a2a2a',{emissive:'#c8963e',emissiveIntensity:.28}));
 const lamps=[];for(let i=0;i<8;i++)for(const s of[-1,1]){const x=s*2.4,z=9+i*3.2;B(.12,.7,.12,x,.75,z,char);const b=B(.22,.22,.22,x,1.18,z,new T.MeshBasicMaterial({color:'#ffcf80'}));lamps.push(b);}
 // trees
 const tree=(x,z,s,palm)=>{const g=new T.Group();g.position.set(x,0,z);
  if(palm){const t=new T.Mesh(new T.CylinderGeometry(.12*s,.2*s,5*s,7),M('#4a3828'));t.position.y=2.5*s;g.add(t);for(let i=0;i<9;i++){const l=new T.Mesh(new T.BoxGeometry(2.6*s,.05,.5*s),M('#2f6a3a'));l.position.set(Math.cos(i/9*6.28)*1.2*s,5*s,Math.sin(i/9*6.28)*1.2*s);l.rotation.y=-i/9*6.28;l.rotation.z=-.35;g.add(l);}}
  else{const t=new T.Mesh(new T.CylinderGeometry(.1*s,.15*s,1.4*s,6),M('#3b2d22'));t.position.y=.7*s;g.add(t);const c=new T.Mesh(new T.IcosahedronGeometry(1.5*s,0),M('#244b2b',{roughness:1}));c.position.y=2.3*s;g.add(c);}
  sc.add(g);};
 [[-18,9,1.2,1],[-15,14,1,0],[18,5,1.3,1],[21,12,1,0],[-24,3,1.1,0],[26,6,1.2,1],[-8,16,.9,0],[-20,20,1.4,1],[14,24,1.2,0],[-12,28,1.1,1],[24,26,1.3,1],[-26,16,1,0]].forEach(t=>tree(...t[0]===undefined?t:t.slice(0,2).concat([t[2],t[3]])));
 // hedges
 B(7,.8,.6,-7,.8,7.8,M('#17301b'));B(7,.8,.6,-14,.8,7.8,M('#17301b'));
 // stars
 const sg=new T.BufferGeometry(),sp=[];for(let i=0;i<500;i++){const a=Math.random()*6.28,e=.25+Math.random()*1.1,R=380;sp.push(Math.cos(a)*Math.cos(e)*R,Math.sin(e)*R,Math.sin(a)*Math.cos(e)*R);}
 sg.setAttribute('position',new T.Float32BufferAttribute(sp,3));sc.add(new T.Points(sg,new T.PointsMaterial({color:'#fff',size:1.4,sizeAttenuation:false,fog:false,transparent:true,opacity:.7})));
 sc.add(new T.HemisphereLight('#7a6a9a','#1a1a12',.45));
 const dir=new T.DirectionalLight('#ff9c5a',.8);dir.position.set(-60,12,-80);sc.add(dir);
 const resize=()=>{const w=host.clientWidth,h=host.clientHeight;r.setSize(w,h,false);cam.aspect=w/h;cam.fov=w/h<1?60:42;cam.updateProjectionMatrix();};
 resize();addEventListener('resize',resize);
 let run=true,vis=true,t0=performance.now();
 const io=new IntersectionObserver(e=>{vis=e[0].isIntersecting;},{threshold:0});io.observe(host);
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 function frame(now){
  if(!run)return;requestAnimationFrame(frame);if(!vis||document.hidden)return;
  const t=reduce?0.35:(now-t0)/1000,p=.5-.5*Math.cos(t*2*Math.PI/90);   // slow ping-pong glide (90 s loop)
  cam.position.set(Math.sin(t*.13)*5-3+(1-p)*-4,8.5-p*5.4,66-p*38);cam.lookAt(0+Math.sin(t*.1)*1.2,2.6+(1-p)*1.2,2);
  const fl=1+Math.sin(t*3.1)*.04;glow.forEach((l,i)=>l.intensity=2*fl*(i===2?1.1:1));lamps.forEach((b,i)=>b.material.color.setScalar(.95+Math.sin(t*2+i)*.05));
  r.render(sc,cam);}
 requestAnimationFrame(frame);
 return {stop(){run=false;io.disconnect();removeEventListener('resize',resize);r.dispose();r.domElement.remove();}};
}
window.AURUM.startHero=startHero;
})();
