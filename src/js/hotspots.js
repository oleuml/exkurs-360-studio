function neighbours(item = scene(),scenes = tour.scenes) {
  const i = scenes.indexOf(item);
  return i < 0 ? [] : [scenes[i-1],scenes[i+1]];
}
function links(item = scene(),scenes = tour.scenes) {
  if (!item) return [];
  if (item.links !== null) return Object.entries(item.links).flatMap(([id,point]) => {
    const target = scenes.find(candidate => candidate.id === id);
    return target ? [{target,...point}] : [];
  });
  return neighbours(item,scenes).flatMap((target,i) => target ? [{target,yaw:i ? .52 : -.52,pitch:-.28}] : []);
}
function makeDraggable(node, {enabled, start, move, finish}) {
  let drag = null;
  let suppressClick = false;
  node.classList.add('draggable');
  node.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (drag || event.button !== 0 || !enabled()) return;
    drag = {id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
    node.setPointerCapture(event.pointerId);
  });
  node.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx,dy) < 4) return;
      drag.moved = true;
      node.classList.add('dragging');
      start();
    }
    move(dx,dy);
  });
  function end(event, commit) {
    if (drag?.id !== event.pointerId) return;
    const moved = drag.moved;
    drag = null;
    node.classList.remove('dragging');
    if (moved) {
      suppressClick = true;
      finish(commit);
    }
  }
  node.addEventListener('pointerup', event => end(event,true));
  node.addEventListener('pointercancel', event => end(event,false));
  node.addEventListener('lostpointercapture', event => end(event,false));
  node.addEventListener('click', event => {
    if (suppressClick && event.detail) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },true);
}
function dragHotspot(hotspot, commit) {
  let center, original;
  makeDraggable(hotspot.node,{
    enabled:() => !player && !placement,
    start() {
      const box = hotspot.node.getBoundingClientRect();
      center = [box.left+box.width/2,box.top+box.height/2];
      original = {yaw:hotspot.yaw,pitch:hotspot.pitch};
    },
    move(dx,dy) {
      const box = viewport.getBoundingClientRect();
      const point = pointAt(clamp(center[0]+dx,box.left+box.width*.04,box.right-box.width*.04),
        clamp(center[1]+dy,box.top+box.height*.07,box.bottom-box.height*.07));
      Object.assign(hotspot,point);
      schedule();
    },
    finish(confirmed) {
      if (confirmed) {
        commit({yaw:hotspot.yaw,pitch:hotspot.pitch});
        save();
      } else Object.assign(hotspot,original);
      schedule();
    }
  });
}
function manualLinks(item) {
  return item.links ??= Object.fromEntries(links(item).map(({target,...point}) => [target.id,point]));
}
function setArrowLabel(node,target,label) {
  const text = label?.trim();
  const caption = node.querySelector('.nav-label');
  caption.textContent = text || '';
  caption.hidden = !text;
  node.setAttribute('aria-label',text ? text+' · Zu '+target.name : 'Zu '+target.name);
}
function markerDisplay(item) {
  const display = item.display ?? {symbol:true,number:false,title:true};
  return markerOptions.some(option => display[option]) ? display : {symbol:true,number:false,title:false};
}
function renderStationMarker(node,item) {
  const display = markerDisplay(item);
  const number = scene().stations.indexOf(item)+1;
  const title = item.title.trim();
  const done = player && stationDone(item);
  const parts = [];
  if (display.symbol || (!display.number && !title)) parts.push(['symbol','i']);
  if (display.number) parts.push(['number',String(number)]);
  if (display.title && title) parts.push(['title',title]);
  node.replaceChildren(...parts.map(([kind,text]) => {
    const part = document.createElement('span');
    part.className = 'marker-'+kind;
    part.textContent = text;
    part.setAttribute('aria-hidden','true');
    return part;
  }));
  node.classList.toggle('completed',done);
  node.setAttribute('aria-label','Station '+number+(title ? ' · '+title : '')+(done ? ' · abgeschlossen' : ''));
}
function stationDone(item) {
  return completedStations.get(current)?.has(item.id) ?? false;
}
function remainingStations() {
  return scene()?.stations.filter(item => !stationDone(item)).length ?? 0;
}
function canLeave() {return !player || remainingStations() === 0;}
function showProgress(message) {
  clearTimeout(progressTimer);
  const note = $('progress-note');
  note.hidden = !message;
  note.textContent = message;
  if (message) progressTimer = setTimeout(() => {note.hidden = true;},4500);
}
function blockedMessage() {
  const count = remainingStations();
  return count === 1 ? 'Schließe zuerst die letzte Station dieser Szene ab.' :
    'Schließe zuerst die '+count+' verbleibenden Stationen dieser Szene ab.';
}
function refreshProgress() {
  const locked = !canLeave();
  for (const {node} of hotspots) {
    if (node.dataset.destination) node.setAttribute('aria-disabled',String(locked));
    if (node.dataset.station) {
      const item = scene().stations.find(entry => entry.id === node.dataset.station);
      if (item) renderStationMarker(node,item);
    }
  }
  for (const id of ['prev','next']) {
    const node = $(id);
    node.setAttribute('aria-disabled',String(locked || node.disabled));
  }
  for (const node of $('map-pins').querySelectorAll('[data-destination]')) {
    node.setAttribute('aria-disabled',String(locked && node.dataset.destination !== current));
  }
  schedule();
}
function completeStation(item) {
  if (!player || !scene()?.stations.includes(item) || stationDone(item)) return;
  if (!completedStations.has(current)) completedStations.set(current,new Set());
  completedStations.get(current).add(item.id);
  const justUnlocked = canLeave() && links().length > 0;
  refreshProgress();
  renderStationProgress(item);
  if (justUnlocked) showProgress('Alle Stationen abgeschlossen. Die Szenenpfeile sind freigeschaltet.');
}
const arrowSVG = '<svg viewBox="0 0 84 54" aria-hidden="true" focusable="false"><path class="arrow-base" d="M7 29 42 5 77 29 77 35 58 34 61 47 61 53 23 53 23 47 26 34 7 35Z"/><path class="arrow-top" d="M7 29 42 5 77 29 55 27 61 47 23 47 29 27Z"/></svg><span class="nav-lock" aria-hidden="true">🔒</span>';
function renderHotspots() {
  hotspots = [];
  $('hotspots').replaceChildren();
  const active = scene();
  for (const item of active?.stations ?? []) {
    const node = button('','marker',() => {
      if (placement) return;
      if (!player) { selectedStation = item.id; renderProperties(); }
      openStation(item);
    });
    node.dataset.station = item.id;
    const hotspot = {node,yaw:item.yaw,pitch:item.pitch};
    if (!player) dragHotspot(hotspot,point => {
      Object.assign(item,point);
      selectedStation = item.id;
      renderProperties();
    });
    $('hotspots').append(node);
    hotspots.push(hotspot);
  }
  for (const item of links()) {
    const node = button('','nav-marker',() => {if (!placement) go(item.target.id);});
    node.innerHTML = arrowSVG+'<span class="nav-label" hidden></span>';
    node.dataset.destination = item.target.id;
    setArrowLabel(node,item.target,item.label);
    node.title = item.target.name;
    const hotspot = {node,yaw:item.yaw,pitch:item.pitch};
    if (!player) dragHotspot(hotspot,point => {
      Object.assign(manualLinks(active)[item.target.id],point);
      renderProperties();
    });
    $('hotspots').append(node);
    hotspots.push(hotspot);
  }
  refreshProgress();
}
function go(id) {
  if (id === current) return;
  if (!canLeave()) {showProgress(blockedMessage());return;}
  showProgress('');
  if (player && id) visitedScenes.add(id);
  const destination = hotspots.find(({node}) => node.dataset.destination === id)?.node;
  const hasTargetMedia = tour.scenes.some(item => item.id === id && item.media);
  const revealScene = scene() && hasTargetMedia ? startSceneTransition(destination) : undefined;
  if (dialog.open) dialog.close();
  current = id;
  selectedStation = null;
  setPlacement(null);
  render();
  loadMedia(revealScene);
}
