function placingInPanorama() {
  return ['new','station','link'].includes(placement?.type);
}
function setPlacement(value) {
  placement = value;
  viewport.classList.toggle('placing',placingInPanorama());
  $('map').classList.toggle('editing',value?.type === 'map');
  $('map').classList.toggle('connecting',value?.type === 'connect');
  $('connect-map').setAttribute('aria-pressed',String(value?.type === 'connect'));
  if (!value) status('');
  else if (value.type === 'connect') status('Wähle auf der Karte das Ziel für die Verbindung ab '+scene().name+'. Esc beendet die Auswahl.');
  else if (value.type === 'map') status('Klicke auf die Karte, um die Szene zu positionieren. Esc beendet das Setzen.');
  else status('Klicke in das Panorama, um den Marker zu setzen. Esc beendet das Setzen.');
}
function pointAt(x,y) {
  const box = viewport.getBoundingClientRect();
  const cam = camera();
  const u = (2*(x-box.left)/box.width-1)*cam.scale*cam.aspect;
  const v = (1-2*(y-box.top)/box.height)*cam.scale;
  const d = cam.forward.map((n,i) => n + cam.right[i]*u + cam.up[i]*v);
  return {yaw:Math.atan2(d[0],d[2]),pitch:Math.atan2(d[1],Math.hypot(d[0],d[2]))};
}
let drag;
viewport.addEventListener('pointerup',startAmbient);
viewport.onpointerdown = event => {
  if (event.target.closest('button') || event.button !== 0 || drag) return;
  drag = {id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
  viewport.setPointerCapture(event.pointerId);
};
viewport.onpointermove = event => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
  if (!drag.moved && Math.hypot(dx,dy) < 4) return;
  drag = {id:event.pointerId,x:event.clientX,y:event.clientY,moved:true};
  const sensitivity = fov*Math.PI/180 / viewport.clientHeight;
  yaw = (yaw - dx*sensitivity) % (2*Math.PI);
  pitch = clamp(pitch+dy*sensitivity,-1.54,1.54);
  schedule();
};
viewport.onpointercancel = () => {drag = null;};
viewport.onpointerup = event => {
  if (drag?.id !== event.pointerId) return;
  const click = !drag.moved;
  drag = null;
  if (click && placingInPanorama() && scene()) {
    const point = pointAt(event.clientX,event.clientY);
    if (placement.type === 'new') {
      const entry = {id:uid(),title:'Station '+(scene().stations.length+1),text:'',...point};
      scene().stations.push(entry);
      selectedStation = entry.id;
    } else if (placement.type === 'station' && station()) {
      Object.assign(station(),point);
    } else if (placement.type === 'link') {
      const custom = manualLinks(scene());
      custom[placement.target] = {...custom[placement.target],...point};
    }
    setPlacement(null);
    render();
    save();
    if (station()) $('station-title').focus();
  }
};
function zoom(change) { fov = clamp(fov + change,28,105); schedule(); }
viewport.addEventListener('wheel',event => {event.preventDefault();zoom(Math.sign(event.deltaY)*5);},{passive:false});
viewport.onkeydown = event => {
  if (event.target !== viewport) return;
  const adjust = {ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]}[event.key];
  if (adjust) {
    event.preventDefault();
    yaw += adjust[0];
    pitch = clamp(pitch+adjust[1],-1.54,1.54);
    schedule();
  } else if (event.key === '+' || event.key === '-') {
    event.preventDefault();
    zoom(event.key === '+' ? -8 : 8);
  } else if (event.key === 'Enter' && placingInPanorama()) {
    event.preventDefault();
    const box = viewport.getBoundingClientRect();
    drag = {id:-1,moved:false};
    viewport.onpointerup({pointerId:-1,clientX:box.left+box.width/2,clientY:box.top+box.height/2});
  }
};
document.addEventListener('keydown',event => {if(event.key === 'Escape' && placement) setPlacement(null);});
