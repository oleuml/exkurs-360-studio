// Exkurs-Studio-Projektformat (*.exkurs.json) – gemeinsamer Code für Studio und Skill.
// Ohne Abhängigkeiten; läuft im Browser und in Node ≥ 18 (Blob, fetch, btoa sind dort global).
//
// Im Studio ersetzt dieses Modul projectFile, inlineAsset/dataURL, hydrateProject und
// readProjectFile. Der Skill (scripts/exkurs.mjs) erzeugt und prüft Dateien mit denselben Funktionen.

export const FORMAT = 'exkurs-studio-project';
export const VERSION = 1;
export const FILE_SUFFIX = '.exkurs.json';
export const markerOptions = ['symbol','number','title'];
export const blank = () => ({title:'Unbenannte Exkursion',scenes:[],map:null});

// ---------- IDs und Datensätze ----------
export const uid = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
export const isID = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(value) && !(value in Object.prototype);

/** Lesbare, eindeutige ID aus einem Titel („Am Dorfbrunnen“ → „am-dorfbrunnen“). */
export function slugID(text,taken = new Set()) {
  const base = String(text ?? '').toLowerCase()
    .replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss')
    .normalize('NFKD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'') || 'id';
  let id = base, n = 2;
  while (taken.has(id) || !isID(id)) id = base+'-'+n++;
  taken.add(id);
  return id;
}

/** Neue Szene; links:null bedeutet „automatisch mit vorheriger/nächster Szene verbinden“. */
export const sceneRecord = ({id = uid(),name,media,ambient = null,map = null,links = null,stations = []}) =>
  ({id,name,media,ambient,map,links,stations});

export const stationRecord = ({id = uid(),title = '',text = '',yaw = 0,pitch = 0,audio = null,media = null,display}) =>
  ({id,title,text,yaw,pitch,audio,media,...(display ? {display} : {})});

// ---------- Blickrichtungen ----------
// Gleiche Abbildung wie der Panorama-Shader des Studios:
//   u = fract(0.5 + yaw/2π)   v = 0.5 − pitch/π
// Bildmitte = yaw 0, nach rechts positiver yaw, nach oben positiver pitch (Radiant).
const TAU = 2*Math.PI;
export const clampPitch = pitch => Math.min(1.54,Math.max(-1.54,pitch));
export const wrapYaw = yaw => ((yaw+Math.PI) % TAU + TAU) % TAU - Math.PI;
export const anglesFromUV = (u,v) => ({yaw:wrapYaw((u-.5)*TAU),pitch:clampPitch((.5-v)*Math.PI)});
export const uvFromAngles = (yaw,pitch) => ({u:((.5+yaw/TAU) % 1 + 1) % 1,v:.5-pitch/Math.PI});
export const anglesFromDegrees = (yawDeg,pitchDeg = 0) =>
  ({yaw:wrapYaw(yawDeg*Math.PI/180),pitch:clampPitch(pitchDeg*Math.PI/180)});

// ---------- Medien einbetten ----------
export async function dataURL(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return 'data:'+(blob.type || 'application/octet-stream')+';base64,'+btoa(binary);
}

/** {name,type,blob} → {name,type,url:data:…}; bereits eingebettete Medien bleiben unverändert. */
export async function inlineAsset(item) {
  if (!item) return null;
  if (item.url) return item;
  return {name:item.name,type:item.type,url:await dataURL(item.blob)};
}

/** Bettet alle Medien der Tour ein und liefert den Dateiinhalt der .exkurs.json als Text. Verändert snapshot. */
export async function projectJSON(snapshot) {
  snapshot.map = await inlineAsset(snapshot.map);
  for (const item of snapshot.scenes) {
    item.media = await inlineAsset(item.media);
    item.ambient = await inlineAsset(item.ambient);
    for (const entry of item.stations) {
      entry.audio = await inlineAsset(entry.audio);
      entry.media = await inlineAsset(entry.media);
    }
  }
  return '{"format":"'+FORMAT+'","version":'+VERSION+',"tour":'+JSON.stringify(snapshot)+'}';
}

// ---------- Lesen und prüfen ----------
export async function hydrateProject(value,readAsset) {
  const isRecord = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const isPosition = point => isRecord(point) && Number.isFinite(point.yaw) && Number.isFinite(point.pitch);
  const isMapPoint = point => Array.isArray(point) && point.length === 2 && point.every(n => Number.isFinite(n) && n >= 0 && n <= 1);
  const fail = () => {throw Error('Die Datei enthält kein gültiges Exkurs-Studio-Projekt.');};
  async function media(item,allowed) {
    if (item == null) return null;
    if (!isRecord(item) || typeof item.name !== 'string' || typeof item.type !== 'string' ||
        !allowed.includes(item.type.split('/')[0]) || typeof item.url !== 'string') return fail();
    const blob = await readAsset(item.url);
    return {name:item.name,type:item.type,blob:blob.type === item.type ? blob : blob.slice(0,blob.size,item.type)};
  }
  if (!isRecord(value) || typeof value.title !== 'string' || !Array.isArray(value.scenes)) return fail();
  const ids = new Set(value.scenes.map(item => item?.id));
  if (ids.size !== value.scenes.length || [...ids].some(id => !isID(id))) return fail();
  const result = {title:value.title,map:await media(value.map,['image']),scenes:[],route:{}};
  if (value.route != null && !isRecord(value.route)) return fail();
  for (const [key,point] of Object.entries(value.route ?? {})) {
    const parts = key.split(':');
    if (parts.length === 2 && parts.every(id => ids.has(id)) && isMapPoint(point)) result.route[key] = point;
  }
  for (const item of value.scenes) {
    if (typeof item.name !== 'string' || !Array.isArray(item.stations) ||
        (item.map != null && !isMapPoint(item.map)) || (item.links !== null && !isRecord(item.links))) return fail();
    const frame = {
      id:item.id,name:item.name,map:item.map ?? null,links:item.links === null ? null : {},
      media:await media(item.media,['image','video']),ambient:await media(item.ambient,['audio']),stations:[]
    };
    if (!frame.media) return fail();
    for (const [id,link] of Object.entries(item.links ?? {})) {
      if (!ids.has(id) || id === item.id || !isPosition(link)) return fail();
      frame.links[id] = {yaw:link.yaw,pitch:link.pitch,...(typeof link.label === 'string' ? {label:link.label} : {})};
    }
    const seen = new Set();
    for (const entry of item.stations) {
      if (!isPosition(entry) || !isID(entry.id) || seen.has(entry.id) ||
          typeof entry.title !== 'string' || typeof entry.text !== 'string') return fail();
      seen.add(entry.id);
      const {id,title,text,yaw,pitch} = entry;
      const station = {id,title,text,yaw,pitch,
        audio:await media(entry.audio,['audio']),media:await media(entry.media,['image','video'])};
      if (isRecord(entry.display)) {
        station.display = Object.fromEntries(markerOptions.map(key => [key,entry.display[key] === true]));
      }
      frame.stations.push(station);
    }
    result.scenes.push(frame);
  }
  return result;
}

/** Text einer .exkurs.json → Tour mit Blobs (wirft bei ungültigen Dateien). */
export async function readProjectText(text) {
  const value = JSON.parse(text);
  if (value?.format !== FORMAT || value.version !== VERSION) throw Error('Wähle eine Exkurs-Studio-Projektdatei.');
  return hydrateProject(value.tour,async url => {
    if (!url.startsWith('data:')) throw Error('Eine Mediendatei fehlt in der Projektsicherung.');
    const response = await fetch(url);
    if (!response.ok) throw Error('Eine Mediendatei konnte nicht geladen werden.');
    return response.blob();
  });
}
