// Keep Three and the atlas off the menu's critical path. A screen may be
// replaced while its renderer downloads, or receive input before it mounts.
export function mountShip(host,trade){
  let disposed=false,ship;
  import('./desk-ship.js').then(({mountShip})=>{
    if(!disposed&&host?.isConnected)ship=mountShip(host,trade);
  }).catch(()=>{if(host&&!disposed)host.hidden=true;});
  return {dispose(){disposed=true;ship?.dispose();}};
}

export function mountTacticalGlobe(host,{onUnavailable,...options}){
  let disposed=false,view;
  const pending=[];
  const status=document.createElement('span');
  status.className='map-loading';
  status.setAttribute('role','status');
  status.textContent='Loading globe…';
  host.append(status);
  import('./globe3d.js').then(({mountTacticalGlobe})=>{
    if(disposed||!host.isConnected)return;
    const pins=host.querySelector('.orb-pins');
    view=mountTacticalGlobe(host,options);
    if(pins)host.append(pins);
    for(const [method,args] of pending)view[method]?.(...args);
    pending.length=0;
  }).catch(error=>{
    if(disposed||!host.isConnected)return;
    console.warn('Globe unavailable, switching to chart',error);
    status.remove();
    onUnavailable();
  });
  const controls={
    snapshot:()=>view?.snapshot?.(),
    dispose(){disposed=true;pending.length=0;status.remove();view?.dispose();}
  };
  for(const method of ['updateState','focusStrait','setLayers','setPaused','restore','zoom']){
    controls[method]=(...args)=>{
      if(disposed)return;
      if(view)view[method]?.(...args);
      else pending.push([method,args]);
    };
  }
  return controls;
}
