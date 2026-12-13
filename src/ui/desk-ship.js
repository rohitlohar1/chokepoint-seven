import * as THREE from 'three';

// A presentation model on the president's desk. Draw only when the camera moves.
export function mountShip(host, trade) {
  let renderer;
  try {
    renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
  } catch {
    host.hidden=true;
    return null;
  }
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(28,1,.1,60);
  camera.position.set(0,2.7,9);
  camera.lookAt(0,.36,0);
  const model=new THREE.Group();
  scene.add(model);
  scene.add(new THREE.HemisphereLight(0xffefcb,0x826042,1.8));
  const sun=new THREE.DirectionalLight(0xffbd75,3);
  sun.position.set(-4,3,1);
  scene.add(sun);
  const cube=new THREE.BoxGeometry();
  const palette=new Map();
  function part(color,x,y,z,w,h,d,geometry=cube){
    if(!palette.has(color))palette.set(color,new THREE.MeshStandardMaterial({color,metalness:.27,roughness:.48}));
    const mesh=new THREE.Mesh(geometry,palette.get(color));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    model.add(mesh);
  }
  const gold=0xd89c51, ivory=0xead9b2, navy=0x152536;
  part(0x30170d,0,-.34,0,6,.18,1.42);
  part(gold,0,-.24,0,5.9,.035,1.36);
  for(const x of [-1.6,1.6])part(gold,x,-.09,0,.14,.34,.14);
  const shape=new THREE.Shape();
  shape.moveTo(-3,0);
  shape.quadraticCurveTo(-2.67,-.55,-1.9,-.55);
  shape.lineTo(2.5,-.55);
  shape.lineTo(2.5,.55);
  shape.lineTo(-1.9,.55);
  shape.quadraticCurveTo(-2.67,.55,-3,0);
  const hull=new THREE.ExtrudeGeometry(shape,{depth:1,bevelEnabled:false}).rotateX(-Math.PI/2);
  part(0xa5361c,0,.03,0,.97,.16,.92,hull);
  part(navy,0,.19,0,1,.4,1,hull);
  part(gold,0,.59,0,1,.025,1,hull);
  for(let i=0;i<7;i++)for(let j=0;j<3;j++){
    const stacks=Math.min(3,Math.ceil(trade/10));
    for(let k=0;k<stacks-(i+j)%2;k++){
      part([0x9b3526,0x315361,0xc18638,0x7b8272][(i+j*2+k)%4],-1.98+i*.51,.715+k*.21,(j-1)*.325,.48,.2,.31);
    }
  }
  part(ivory,1.65,1,0,.52,.85,.72);
  part(navy,1.65,1.41,0,.59,.13,1);
  part(ivory,1.65,1.5,0,.63,.06,1.04);
  part(gold,1.65,1.72,0,.035,.45,.035);
  part(gold,1.65,1.8,0,.04,.03,.46);
  part(0x932c1b,2.15,.88,0,.22,.54,.36);
  part(navy,2.15,1.16,0,.22,.08,.36);
  host.append(renderer.domElement);
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  function paint(yaw=.34){
    model.rotation.y=yaw;
    renderer.render(scene,camera);
  }
  const size=new ResizeObserver(()=>{
    if(!host.clientWidth||!host.clientHeight)return;
    camera.aspect=host.clientWidth/host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth,host.clientHeight);
    paint();
  });
  size.observe(host);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    host.onpointermove=e=>paint(.34+((e.clientX-host.getBoundingClientRect().left)/host.clientWidth-.5)*1.15);
    host.onpointerleave=()=>paint();
  }
  return {dispose(){
    size.disconnect();
    cube.dispose();
    hull.dispose();
    palette.forEach(m=>m.dispose());
    renderer.dispose();
  }};
}
