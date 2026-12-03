function renderScenes() {
  $('scene-count').textContent = tour.scenes.length;
  $('scene-list').replaceChildren(...tour.scenes.map(item => {
    const node = button('','scene-row',() => go(item.id));
    const thumbnail = document.createElement(isVideo(item.media) ? 'span' : 'img');
    if (isVideo(item.media)) {thumbnail.className = 'thumb-icon';thumbnail.textContent = '▶';}
    else {thumbnail.src = mediaURL(item.media);thumbnail.alt = '';}
    const label = document.createElement('span');
    const strong = document.createElement('strong');
    const kind = document.createElement('small');
    strong.textContent = item.name;
    kind.textContent = isVideo(item.media) ? '360°-Video' : '360°-Bild';
    label.append(strong,kind);
    node.append(thumbnail,label);
    node.setAttribute('aria-current',String(item.id === current));
    return node;
  }));
}
function describeFile(id,item,remove) {
  const holder = $(id);
  holder.replaceChildren();
  if (!item) return;
  holder.append(document.createTextNode(item.name+' '),button('Entfernen','compact',remove));
}
function renderMarkerOptions(item) {
  const display = markerDisplay(item);
  const count = markerOptions.filter(option => display[option]).length;
  for (const option of markerOptions) {
    const field = $('marker-'+option);
    field.checked = Boolean(display[option]);
    field.disabled = field.checked && count === 1;
  }
}
function renderProperties() {
  const item = scene();
  $('properties').hidden = !item;
  $('no-properties').hidden = Boolean(item);
  if (!item) return;
  $('scene-name').value = item.name;
  describeFile('ambient-file',item.ambient,() => replaceAmbient(item,null));
  $('up').disabled = index() === 0;
  $('down').disabled = index() === tour.scenes.length-1;
  $('station-list').replaceChildren(...item.stations.map(entry => {
    const node = button('● '+entry.title,'station-row',() => {
      selectedStation = entry.id;
      setPlacement(null);
      yaw = entry.yaw; pitch = entry.pitch;
      schedule();
      renderProperties();
      $('station-title').focus();
    });
    node.setAttribute('aria-current',String(entry.id === selectedStation));
    return node;
  }));
  if (!item.stations.length) {
    const p = document.createElement('p');
    p.className = 'notice';
    p.textContent = 'Setze eine Station direkt im Panorama.';
    $('station-list').append(p);
  }
  const active = station();
  $('station-editor').hidden = !active;
  if (active) {
    $('station-title').value = active.title;
    renderMarkerOptions(active);
    $('station-text').value = active.text;
    for (const [field,id] of [['audio','audio-file'],['media','media-file']]) {
      describeFile(id,active[field],() => {
        release(active[field]); delete active[field]; renderProperties(); save();
      });
    }
  }
  $('auto-links').disabled = item.links === null;
  const targetList = $('link-editor');
  targetList.replaceChildren();
  const activeLinks = links();
  for (const target of tour.scenes.filter(candidate => candidate !== item)) {
    const link = activeLinks.find(entry => entry.target === target);
    const linked = Boolean(link);
    const setting = document.createElement('div');
    setting.className = 'link-setting';
    const row = document.createElement('div');
    row.className = 'tools';
    row.append(button((linked ? 'Versetzen · ' : 'Setzen · ')+target.name,'station-row',() => {
      setPlacement({type:'link',target:target.id});
      viewport.focus();
    }));
    if (linked) {
      const remove = button('✕','compact danger',() => {
        delete manualLinks(item)[target.id];
        render();
        save();
      });
      remove.setAttribute('aria-label','Pfeil zu '+target.name+' entfernen');
      row.append(remove);
    }
    setting.append(row);
    if (linked) {
      const field = document.createElement('input');
      field.type = 'text';
      field.maxLength = 100;
      field.value = link.label ?? '';
      field.setAttribute('aria-label','Pfeiltext für '+target.name);
      const label = document.createElement('label');
      label.textContent = 'Pfeiltext (optional)';
      label.append(field);
      setting.append(label);
      field.oninput = () => {
        manualLinks(item)[target.id].label = field.value;
        $('auto-links').disabled = false;
        const arrow = hotspots.find(({node}) => node.dataset.destination === target.id)?.node;
        if (arrow) setArrowLabel(arrow,target,field.value);
        save();
      };
    }
    targetList.append(setting);
  }
  if (!targetList.childElementCount) {
    const p = document.createElement('p');
    p.className = 'notice empty';
    p.textContent = 'Füge eine zweite Szene hinzu.';
    targetList.append(p);
  }
}
function render() {
  document.body.classList.toggle('player',player);
  if (!exported) refreshDiskSave();
  $('leave-preview').hidden = !player || Boolean(exported);
  $('player-title').hidden = !player;
  $('player-title').textContent = tour.title;
  $('mode-label').textContent = player ? '360°-Exkursion' : 'Exkursion bearbeiten';
  $('scene-title').textContent = scene()?.name ?? '360°-Ansicht';
  $('tour-title').value = tour.title;
  $('scene-title').title = scene()?.name ?? '';
  const [prev,next] = neighbours();
  $('prev').disabled = !prev;
  $('next').disabled = !next;
  $('prev').title = prev?.name ?? '';
  $('next').title = next?.name ?? '';
  if (!player) {renderScenes();renderProperties();}
  if (!exported) renderMap();
  renderHotspots();
}
function typedFile(file,allowed) {
  if (!file) return null;
  const formats = {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif',gif:'image/gif',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',aac:'audio/aac'};
  const type = file.type || formats[file.name.split('.').at(-1).toLowerCase()] || '';
  if (!allowed.includes(type.split('/')[0])) return null;
  return {name:file.name,type,blob:file.type === type ? file : file.slice(0,file.size,type)};
}
function readUpload(id,allowed,handler) {
  $(id).onchange = event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const value = typedFile(file,allowed);
    if (!value) {status('Dieses Dateiformat passt hier nicht.');return;}
    handler(value);
  };
}
$('add-scene').onclick = () => $('scene-upload').click();
$('scene-upload').onchange = event => {
  const files = Array.from(event.target.files);
  event.target.value = '';
  const additions = files.flatMap(file => {
    const item = typedFile(file,['image','video']);
    if (!item) return [];
    return [{id:uid(),name:file.name.replace(/\.[^.]+$/,'').slice(0,120),media:item,map:null,links:null,stations:[]}];
  });
  if (additions.length) {
    tour.scenes.push(...additions);
    go(additions[0].id);
    save();
  }
  if (additions.length !== files.length) status('Einige Dateien wurden übersprungen. Wähle Bild- oder Videodateien.');
};
$('map-upload-button').onclick = () => $('map-upload').click();
readUpload('map-upload',['image'],value => {release(tour.map);tour.map=value;renderMap();save();});
$('map-reset').onclick = () => {release(tour.map);tour.map=null;renderMap();save();};
$('place-map').onclick = () => setPlacement({type:'map'});
$('connect-map').onclick = () => {
  if (placement?.type === 'connect') setPlacement(null);
  else {
    setPlacement({type:'connect'});
    $('map-pins').querySelector('.map-pin[data-destination][aria-current=false]')?.focus();
  }
};
$('edit-route').onclick = () => {setPlacement(null);editingRoute = !editingRoute;renderMap();};
$('reset-route').onclick = () => {delete tour.route;renderMap();save();};
$('map').onclick = event => {
  if (player || placement?.type !== 'map' || !scene()) return;
  const box = $('map').getBoundingClientRect();
  scene().map = [clamp((event.clientX-box.left)/box.width,.03,.97),clamp((event.clientY-box.top)/box.height,.10,.90)];
  setPlacement(null);
  renderMap();
  save();
};
$('tour-title').oninput = event => { tour.title = event.target.value; save(); };
$('scene-name').oninput = event => {
  scene().name = event.target.value;
  $('scene-title').textContent = scene().name;
  renderScenes(); renderMap(); renderHotspots(); save();
};
function replaceAmbient(item,value) {
  const previous = item.ambient;
  if (value) item.ambient = value;
  else delete item.ambient;
  if (value) ambientEnabled = true;
  loadAmbient();
  release(previous);
  renderProperties();
  save();
}
readUpload('scene-ambient',['audio'],value => {if (scene()) replaceAmbient(scene(),value);});
function reorder(delta) {
  const from = index(), to = from+delta;
  if (from < 0 || to < 0 || to >= tour.scenes.length) return;
  const [item] = tour.scenes.splice(from,1);
  tour.scenes.splice(to,0,item);
  render();
  save();
}
$('up').onclick = () => reorder(-1);
$('down').onclick = () => reorder(1);
$('delete-scene').onclick = () => {
  const item = scene();
  if (!item || !confirm('Diese Szene und ihre Stationen löschen?')) return;
  const i = index();
  tour.scenes.splice(i,1);
  for (const target of tour.scenes) if (tour.route) delete tour.route[segmentKey(item.id,target.id)];
  for (const candidate of tour.scenes) if (candidate.links) delete candidate.links[item.id];
  go(tour.scenes[Math.min(i,tour.scenes.length-1)]?.id);
  release(item.media);
  release(item.ambient);
  for (const entry of item.stations) {release(entry.audio);release(entry.media);}
  save();
};
$('add-station').onclick = () => {setPlacement({type:'new'});viewport.focus();};
$('move-station').onclick = () => {setPlacement({type:'station'});viewport.focus();};
$('test-station').onclick = () => {if(station())openStation(station());};
$('delete-station').onclick = () => {
  const active = station();
  if (!active || !confirm('Diese Station löschen?')) return;
  scene().stations.splice(scene().stations.indexOf(active),1);
  release(active.audio);release(active.media);
  selectedStation = null;
  setPlacement(null);render();save();
};
$('station-title').oninput = event => {
  station().title = event.target.value;
  const node = $('station-list').querySelector('[aria-current=true]');
  if (node) node.textContent = '● '+station().title;
  renderHotspots();save();
};
for (const option of markerOptions) {
  $('marker-'+option).onchange = event => {
    const active = station();
    if (!active) return;
    const display = {...markerDisplay(active),[option]:event.target.checked};
    if (markerOptions.some(key => display[key])) active.display = display;
    renderMarkerOptions(active);
    renderHotspots();
    save();
  };
}
$('station-text').oninput = event => {station().text = event.target.value;save();};
for (const [field,id,allowed] of [['audio','station-audio',['audio']],['media','station-media',['image','video']]]) {
  readUpload(id,allowed,value => {
    const active = station();
    if (!active) return;
    release(active[field]);active[field]=value;renderProperties();save();
  });
}
$('auto-links').onclick = () => {scene().links = null;setPlacement(null);render();save();};
$('prev').onclick = () => {const target = neighbours()[0];if(target)go(target.id);};
$('next').onclick = () => {const target = neighbours()[1];if(target)go(target.id);};
$('zoom-in').onclick = () => zoom(-8);
$('zoom-out').onclick = () => zoom(8);
$('reset-view').onclick = resetView;
$('video-play').onclick = () => {
  if (!(media instanceof HTMLVideoElement)) return;
  if (media.paused) media.play().catch(() => status('Das Video konnte nicht abgespielt werden.'));
  else media.pause();
};
$('ambient-toggle').onclick = () => {
  ambientEnabled = ambient.paused;
  if (ambientEnabled) startAmbient();
  else ambient.pause();
};
$('video-sound').onclick = () => {if(media instanceof HTMLVideoElement)media.muted=!media.muted;};
$('preview').onclick = () => {
  completedStations.clear();
  visitedScenes.clear();
  if (current) visitedScenes.add(current);
  player = true;
  setPlacement(null);
  render();
};
$('leave-preview').onclick = () => {player=false;clearSceneTransition();showProgress('');render();};
