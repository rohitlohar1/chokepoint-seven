// Locations are in the 1672 × 941 coordinate system of the harbor artwork.
// Keep the still illustration on its own layer while the weather moves.
export function mountHarbor(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const random = () => Math.random();
  const drops = Array.from({length:245},()=>[random()*1900,random()*1100,random()]);
  const spray = Array.from({length:128},()=>[random(),random(),random()]);
  // Cache a feathered spray sprite. The outer edge is transparent, even
  // at high pixel densities and when the canvas is scaled down on phones.
  const mist = document.createElement('canvas');
  mist.width=mist.height=96;
  const brush=mist.getContext('2d');
  const softness=brush.createRadialGradient(48,48,0,48,48,48);
  softness.addColorStop(0,'#ffe7d2');
  softness.addColorStop(.5,'#ffead55c');
  softness.addColorStop(1,'#ffead500');
  brush.fillStyle=softness;
  brush.fillRect(0,0,96,96);
  const glints = Array.from({length:115},()=>[1390+random()*260,680+random()*155,random()*7]);
  let frame, aimX=0, aimY=0, x=0, y=0, previous=0;
  function aim(event){
    if(event.pointerType==='touch')return;
    aimX=event.clientX/innerWidth-.5;
    aimY=event.clientY/innerHeight-.5;
  }
  function center(){aimX=aimY=0}
  function sky(t){
    // The beam swings out over the water from the forward mast.
    const sweep=Math.sin(t*.68);
    ctx.save();
    ctx.translate(915,157);
    ctx.rotate(-.21+.13*sweep);
    const beam=ctx.createLinearGradient(0,0,-740,0);
    beam.addColorStop(0,'#ffeab8');
    beam.addColorStop(1,'#ffc77300');
    ctx.fillStyle=beam;
    ctx.globalAlpha=.075+.09*(1-sweep*sweep);
    ctx.beginPath();
    ctx.moveTo(0,0);ctx.lineTo(-740,-66);ctx.lineTo(-740,66);
    ctx.closePath();ctx.fill();
    ctx.restore();

    // Vary the wing phase and altitude of each distant gull.
    ctx.save();
    ctx.globalCompositeOperation='source-over';
    ctx.strokeStyle='#241711';
    ctx.lineWidth=1.6;
    const progress=(t/32)%1;
    ctx.globalAlpha=.85*Math.min(1,progress*10,(1-progress)*10);
    for(let i=0;i<7;i++){
      const bx=1690-progress*850+(i%3)*39-i*12;
      const by=91+Math.sin(i*7.8)*27+Math.sin(t*.75+i)*5;
      const wing=4*Math.sin(t*(3.6+i*.12)+i);
      ctx.beginPath();
      ctx.moveTo(bx-8,by-wing);
      ctx.quadraticCurveTo(bx-4,by-3,bx,by+1);
      ctx.quadraticCurveTo(bx+4,by-3,bx+8,by-wing);
      ctx.stroke();
    }
    ctx.restore();
  }
  function size(){
    const scale = Math.min(1.4,canvas.clientWidth/1672*devicePixelRatio);
    canvas.width = Math.round(1672*scale);
    canvas.height = Math.round(941*scale);
    ctx.setTransform(scale,0,0,scale,0,0);
  }
  function glow(x,y,r,alpha){
    const light=ctx.createRadialGradient(x,y,0,x,y,r);
    light.addColorStop(0,'#fffde3');
    light.addColorStop(.09,'#ffbb57');
    light.addColorStop(1,'#ff6d1800');
    ctx.globalAlpha=alpha;
    ctx.fillStyle=light;
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function paint(ms){
    const t=ms/1000;
    const damping=1-Math.exp(-Math.min(64,ms-previous)*.005);
    previous=ms;
    x+=(aimX-x)*damping;
    y+=(aimY-y)*damping;
    canvas.style.translate=`${-x*18}px ${-y*12}px`;
    ctx.clearRect(0,0,1672,941);
    ctx.globalCompositeOperation='lighter';
    const pulse=Math.pow((1+Math.cos(t*2.2))/2,8);
    sky(t);
    glow(915,157,60,.2+.8*pulse);
    glow(1238,391,29,.55+.28*Math.sin(t*4));
    glow(1460,227,200,.11+.05*Math.sin(t*1.3));
    ctx.fillStyle='#ffb64b';
    for(const [x,y,phase] of glints){
      const wave=Math.sin(phase+t*2.7+y*.1);
      ctx.globalAlpha=.4*Math.max(0,wave);
      ctx.fillRect(x+Math.cos(t+phase)*16,y+wave*2,5+phase*3,1.8);
    }
    // Fade in and out within the crest. Keep the near wake clear.
    ctx.globalCompositeOperation='source-over';
    for(const [offset,speed,depth] of spray){
      const age=(offset+t*(.46+speed*.32))%1;
      const x=790+depth*86-age*(105+speed*115);
      const y=654+depth*31-4*age*(1-age)*(18+55*speed)+age*25;
      const visibility=Math.sin(age*Math.PI)**2;
      if(depth<.19){
        const radius=22+age*48;
        ctx.globalAlpha=.047*visibility;
        ctx.drawImage(mist,x-radius,y-radius*.75,radius*2,radius*1.5);
      } else {
        const radius=.9+1.55*depth;
        ctx.globalAlpha=.46*visibility;
        ctx.drawImage(mist,x-radius,y-radius,radius*2,radius*2);
      }
    }
    ctx.strokeStyle='#ffead5';
    for(let i=0;i<3;i++){
      ctx.beginPath();
      ctx.lineCap='round';
      ctx.lineWidth=.65+i*.24;
      ctx.globalAlpha=.085+i*.022;
      for(const [ox,oy,z] of drops){
        if(Math.floor(z*3)!==i)continue;
        const speed=320+z*390;
        const x=(ox+1900-(t*speed*.32)%1900)%1900-80;
        const y=(oy+t*speed)%1100-95;
        ctx.moveTo(x,y);
        ctx.lineTo(x-3-i*2,y+10+i*6);
      }
      ctx.stroke();
    }
    frame=requestAnimationFrame(paint);
  }
  function sync(){
    cancelAnimationFrame(frame);
    if(!motion.matches && !document.hidden) frame=requestAnimationFrame(paint);
    else {
      canvas.style.translate='';
      ctx.clearRect(0,0,1672,941);
    }
  }
  const observer=new ResizeObserver(size);
  observer.observe(canvas);
  window.addEventListener('pointermove',aim);
  document.documentElement.addEventListener('pointerleave',center);
  document.addEventListener('visibilitychange',sync);
  motion.addEventListener('change',sync);
  sync();
  return {dispose(){
    observer.disconnect();
    window.removeEventListener('pointermove',aim);
    document.documentElement.removeEventListener('pointerleave',center);
    document.removeEventListener('visibilitychange',sync);
    motion.removeEventListener('change',sync);
    cancelAnimationFrame(frame);
  }};
}
