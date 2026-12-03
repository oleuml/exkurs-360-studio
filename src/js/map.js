const segmentKey = (from,to) => [from,to].sort().join(':');
function mapSegments(positioned,scenes = tour.scenes) {
  const positions = new Map(positioned.map(entry => [entry.item.id,entry]));
  const segments = new Map();
  for (const from of positioned) {
    for (const {target} of links(from.item,scenes)) {
      const to = positions.get(target.id);
      if (!to || to === from) continue;
      const key = segmentKey(from.item.id,to.item.id);
      if (segments.has(key)) segments.get(key).bidirectional = true;
      else segments.set(key,{key,from,to,bidirectional:false});
    }
  }
  return [...segments.values()];
}
function segmentBend({key,from,to},project = tour) {
  const saved = project.route?.[key];
  if (saved) return saved;
  const [x,y] = from.point;
  const [tx,ty] = to.point;
  if (Math.abs(project.scenes.indexOf(from.item)-project.scenes.indexOf(to.item)) > 1 &&
      Math.abs(y-ty) < .09 && Math.abs(x-tx) > .12) {
    const centerY = (y+ty)/2;
    return [(x+tx)/2,centerY+(centerY > .5 ? -.23 : .23)];
  }
  return null;
}
function updateMapGraphic(positioned,segments) {
  for (const entry of positioned) {
    entry.node.style.left = entry.point[0]*100+'%';
    entry.node.style.top = entry.point[1]*100+'%';
  }
  const position = ([x,y]) => [x*100,y*100].join(',');
  const paths = segments.map(segment => {
    const {from,to,handle} = segment;
    const bend = segmentBend(segment);
    if (handle) {
      const [x,y] = bend ?? from.point.map((value,i) => (value+to.point[i])/2);
      handle.style.left = x*100+'%';
      handle.style.top = y*100+'%';
    }
    return 'M'+position(from.point)+(bend ? ' L'+position(bend) : '')+' L'+position(to.point);
  });
  $('route-line').setAttribute('d',paths.join(' '));
}
function addSceneLink(from,to) {
  if (links(from).some(link => link.target === to)) return false;
  const existing = links(from);
  const candidates = [-.25,-.46,.05].flatMap(pitch =>
    [0,-.45,.45,-.75,.75].map(yaw => ({yaw,pitch})));
  const point = candidates.find(({yaw,pitch}) => existing.every(link =>
    Math.abs(link.yaw-yaw) > .27 || Math.abs(link.pitch-pitch) > .14));
  manualLinks(from)[to.id] = point ?? {yaw:(existing.length*.65) % (2*Math.PI),pitch:-.22};
  return true;
}
function connectScene(target) {
  const from = scene();
  if (!from || target === from) return;
  const outgoingAdded = addSceneLink(from,target);
  const returnAdded = addSceneLink(target,from);
  setPlacement(null);
  render();
  if (outgoingAdded || returnAdded) save();
  status(from.name+' und '+target.name+' sind in beide Richtungen verbunden.');
  $('connect-map').focus();
}
function dragMapPoint(node, read, write, refresh) {
  let original, startPoint;
  makeDraggable(node,{
    enabled:() => !player && !placement,
    start() {original = read(); startPoint = original ?? [parseFloat(node.style.left)/100,parseFloat(node.style.top)/100];},
    move(dx,dy) {
      const box = $('map').getBoundingClientRect();
      write([clamp(startPoint[0]+dx/box.width,.03,.97),clamp(startPoint[1]+dy/box.height,.10,.90)]);
      refresh();
    },
    finish(confirmed) {
      if (confirmed) save();
      else {write(original);refresh();}
    }
  });
}
function renderMap() {
  const img = $('map-image');
  if (tour.map) {
    const url = mediaURL(tour.map);
    if (img.getAttribute('src') !== url) img.src = url;
  } else img.removeAttribute('src');
  img.hidden = !tour.map;
  $('map-base').style.display = tour.map ? 'none' : '';
  $('map-reset').hidden = !tour.map;
  const caption = tour.map ? tour.map.name : 'Schematische Routenkarte';
  $('map-caption').textContent = player ? caption : caption + (editingRoute ? ' · Rauten ziehen, um den Routenverlauf zu ändern' : ' · Kartenpunkte lassen sich ziehen');
  $('edit-route').disabled = tour.scenes.length < 2;
  $('edit-route').setAttribute('aria-pressed',String(editingRoute));
  $('reset-route').hidden = !editingRoute;
  const positioned = tour.scenes.map((item,i) => {
    const node = button(String(i+1),'map-pin',event => {
      if (placement?.type === 'connect') {
        event.stopPropagation();
        connectScene(item);
      } else if (placement?.type !== 'map') {
        event.stopPropagation();
        go(item.id);
      }
    });
    node.title = item.name;
    node.dataset.destination = item.id;
    node.setAttribute('aria-label',item.name);
    node.setAttribute('aria-current',String(item.id === current));
    return {item,node,point:item.map ?? [.12+.76*i/Math.max(1,tour.scenes.length-1),.52]};
  });
  const segments = mapSegments(positioned);
  const refresh = () => updateMapGraphic(positioned,segments);
  const items = positioned.map(entry => entry.node);
  if (!player) for (const entry of positioned) {
    const initial = entry.point;
    dragMapPoint(entry.node,() => entry.item.map,(value) => {
      entry.item.map = value;
      entry.point = value ?? initial;
    },refresh);
  }
  if (!player && editingRoute) for (const segment of segments) {
    const {key,from,to} = segment;
    const handle = button('◆','map-pin route-handle',() => {});
    segment.handle = handle;
    handle.setAttribute('aria-label','Routenverlauf zwischen '+from.item.name+' und '+to.item.name);
    handle.title = 'Routenverlauf ziehen oder mit den Pfeiltasten verschieben';
    const write = value => {
      tour.route ??= {};
      if (value) tour.route[key] = value;
      else delete tour.route[key];
    };
    dragMapPoint(handle,() => tour.route?.[key],write,refresh);
    handle.onkeydown = event => {
      if (placement) return;
      const delta = {ArrowLeft:[-.02,0],ArrowRight:[.02,0],ArrowUp:[0,-.02],ArrowDown:[0,.02]}[event.key];
      if (!delta) return;
      event.preventDefault();
      const point = tour.route?.[key] ?? [parseFloat(handle.style.left)/100,parseFloat(handle.style.top)/100];
      write([clamp(point[0]+delta[0],.03,.97),clamp(point[1]+delta[1],.10,.90)]);
      refresh();
      save();
    };
    items.push(handle);
  }
  $('map-pins').replaceChildren(...items);
  refresh();
  $('place-map').disabled = !scene();
  $('connect-map').disabled = !scene() || tour.scenes.length < 2;
}
