#!/usr/bin/env node
// Kommandozeile des Skills „exkurs-erstellen“. Datei-Logik kommt aus exkurs-format.js (gemeinsam mit dem Studio).
//
//   node exkurs.mjs build PLAN.json [-o AUSGABE.exkurs]   Projektdatei mit Base64-Medien bauen
//   node exkurs.mjs check DATEI.exkurs                    so prüfen, wie das Studio sie öffnet
//   node exkurs.mjs grid PANORAMA [-o raster.png]              Vorschau mit Grad-Raster (braucht sharp)
//   node exkurs.mjs crop PANORAMA --yaw G [--pitch G] [--fov G] [-o ausschnitt.png]
//                                                              Blick wie im Studio auf eine Richtung (braucht sharp)
import {readFile,writeFile,stat} from 'node:fs/promises';
import {basename,dirname,extname,isAbsolute,join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {execSync} from 'node:child_process';
import {
  FILE_SUFFIX,markerOptions,isID,slugID,sceneRecord,stationRecord,
  anglesFromDegrees,anglesFromUV,uvFromAngles,projectJSON,readProjectText
} from './exkurs-format.js';

const TYPES = {
  '.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.avif':'image/avif',
  '.gif':'image/gif','.svg':'image/svg+xml','.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime',
  '.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4','.aac':'audio/aac','.flac':'audio/flac'
};
const deg = rad => Math.round(rad*180/Math.PI);
const die = message => {console.error('FEHLER: '+message); process.exit(1);};

async function loadSharp() {
  try {return (await import('sharp')).default;} catch {}
  try {
    const root = execSync('npm root -g',{encoding:'utf8'}).trim();
    return createRequire(join(root,'_'))('sharp');
  } catch {}
  return null;
}

// ---------- build ----------
async function fileAsset(spec,base,allowed,where) {
  if (spec == null || spec === '' || spec === false) return null;
  if (typeof spec === 'string') spec = {file:spec};
  const path = isAbsolute(spec.file) ? spec.file : join(base,spec.file);
  const type = spec.type ?? TYPES[extname(path).toLowerCase()] ?? '';
  if (!allowed.includes(type.split('/')[0])) die(`${where}: ${basename(path)} hat Typ „${type || 'unbekannt'}“, erlaubt: ${allowed.join(', ')}.`);
  let bytes;
  try {bytes = await readFile(path);} catch {die(`${where}: Datei nicht gefunden: ${path}`);}
  return {name:spec.name ?? basename(path,extname(path)),type,blob:new Blob([bytes],{type}),path};
}

async function pixelSize(path,sharp) {
  if (!sharp || !path) return null;
  try {const {width,height} = await sharp(path).metadata(); return {width,height};} catch {return null;}
}

function direction(entry,where,size) {
  if (Number.isFinite(entry.yaw_deg)) return anglesFromDegrees(entry.yaw_deg,entry.pitch_deg ?? 0);
  if (Number.isFinite(entry.u) && Number.isFinite(entry.v)) return anglesFromUV(entry.u,entry.v);
  if (Number.isFinite(entry.x) && Number.isFinite(entry.y)) {
    if (!size) die(`${where}: Pixelangaben brauchen ein lesbares Panoramabild – nutze sonst yaw_deg/pitch_deg.`);
    return anglesFromUV(entry.x/size.width,entry.y/size.height);
  }
  if (Number.isFinite(entry.yaw) && Number.isFinite(entry.pitch)) return {yaw:entry.yaw,pitch:entry.pitch};
  die(`${where}: Position fehlt (yaw_deg/pitch_deg, x/y oder u/v).`);
}
const rounded = ({yaw,pitch}) => ({yaw:Math.round(yaw*1e4)/1e4,pitch:Math.round(pitch*1e4)/1e4});

async function build(planPath,outPath) {
  const plan = JSON.parse(await readFile(planPath,'utf8'));
  const base = dirname(resolve(planPath));
  if (!Array.isArray(plan.scenes) || !plan.scenes.length) die('Der Plan braucht mindestens eine Szene.');
  const sharp = await loadSharp();

  const sceneIDs = new Set(), lookup = new Map();
  for (const [i,item] of plan.scenes.entries()) {
    if (item.id != null && (!isID(item.id) || sceneIDs.has(item.id))) die(`Szene ${i+1}: ungültige oder doppelte id „${item.id}“.`);
    item._id = item.id ?? slugID(item.name ?? 'szene-'+(i+1),sceneIDs);
    sceneIDs.add(item._id);
    for (const key of [item._id,item.name,String(i+1)]) if (key) lookup.set(key,item._id);
  }
  const sceneID = (key,where) => lookup.get(String(key)) ?? die(`${where}: unbekannte Zielszene „${key}“ (id, Name oder Nummer).`);

  const tour = {title:plan.title ?? 'Unbenannte Exkursion',map:await fileAsset(plan.map,base,['image'],'Karte'),scenes:[]};
  for (const [i,item] of plan.scenes.entries()) {
    const where = `Szene ${i+1} (${item.name ?? ''})`;
    const media = await fileAsset(item.media ?? item.panorama,base,['image','video'],where);
    if (!media) die(where+': Panorama („media“) fehlt.');
    const size = media.type.startsWith('image/') ? await pixelSize(media.path,sharp) : null;
    let links = null;
    if (Array.isArray(item.links)) {
      links = {};
      for (const [j,link] of item.links.entries()) {
        const w = `${where}, Übergang ${j+1}`;
        const to = sceneID(link.to,w);
        if (to === item._id) die(w+': verweist auf die eigene Szene.');
        links[to] = {...rounded(direction(link,w,size)),...(link.label ? {label:String(link.label)} : {})};
      }
    }
    const stationIDs = new Set();
    const stations = [];
    for (const [j,entry] of (item.stations ?? []).entries()) {
      const w = `${where}, Station ${j+1}`;
      if (entry.id != null && (!isID(entry.id) || stationIDs.has(entry.id))) die(`${w}: ungültige oder doppelte id „${entry.id}“.`);
      const display = entry.display && Object.fromEntries(markerOptions.map(key => [key,entry.display[key] === true]));
      stations.push(stationRecord({
        id:entry.id ?? slugID(entry.title || 'station-'+(j+1),stationIDs),
        title:String(entry.title ?? ''),text:String(entry.text ?? ''),...rounded(direction(entry,w,size)),
        audio:await fileAsset(entry.audio,base,['audio'],w+' Ton'),
        media:await fileAsset(entry.media,base,['image','video'],w+' Medium'),display
      }));
      stationIDs.add(stations.at(-1).id);
    }
    tour.scenes.push(sceneRecord({
      id:item._id,name:item.name ?? 'Szene '+(i+1),media,
      ambient:await fileAsset(item.ambient,base,['audio'],where+' Umgebungston'),
      map:item.map ?? null,links,stations
    }));
  }
  if (plan.route) {
    tour.route = {};
    for (const [key,point] of Object.entries(plan.route)) {
      const [a,b] = key.split(':');
      tour.route[sceneID(a,'route')+':'+sceneID(b,'route')] = point;
    }
  }
  const strip = asset => asset && delete asset.path;
  strip(tour.map);
  for (const s of tour.scenes) {strip(s.media); strip(s.ambient); for (const e of s.stations) {strip(e.audio); strip(e.media);}}

  const text = await projectJSON(tour);
  outPath = outPath ? join(dirname(outPath),safeFileName(basename(outPath))) : join(base,safeFileName(tour.title));
  await writeFile(outPath,text);
  await check(outPath);
}

// Dateiname ohne Leerzeichen, Umlaute und Sonderzeichen, damit das Öffnen per Doppelklick überall klappt.
function safeFileName(name) {
  const umlauts = {ä:'ae',ö:'oe',ü:'ue',Ä:'Ae',Ö:'Oe',Ü:'Ue',ß:'ss'};
  const stem = name.normalize('NFC').replace(/\.exkurs(\.json)?$|\.json$/i,'')
    .replace(/[äöüÄÖÜß]/g,letter => umlauts[letter])
    .normalize('NFKD').replace(/\p{M}+/gu,'')
    .replace(/[^A-Za-z0-9_]+/g,'-').replace(/^-+|-+$/g,'');
  return (stem || 'exkursion')+FILE_SUFFIX;
}

// ---------- check ----------
async function check(path) {
  let tour;
  try {tour = await readProjectText(await readFile(path,'utf8'));} catch (error) {die(error.message);}
  const names = new Map(tour.scenes.map(s => [s.id,s.name]));
  console.log(`OK  ${path}  (${((await stat(path)).size/1e6).toFixed(1)} MB)`);
  console.log(`„${tour.title}“ · ${tour.scenes.length} Szene(n)${tour.map ? ' · eigene Karte' : ''}`);
  for (const [i,s] of tour.scenes.entries()) {
    const links = s.links === null ? 'automatisch (vorige/nächste Szene)' :
      Object.entries(s.links).map(([id,l]) => `${names.get(id)} @ ${deg(l.yaw)}°/${deg(l.pitch)}°`).join(', ') || 'keine';
    console.log(`  ${i+1}. ${s.name} [${s.media.type}]${s.ambient ? ' + Umgebungston' : ''} · Übergänge: ${links}`);
    for (const e of s.stations) {
      console.log(`     – ${e.title} (${deg(e.yaw)}°/${deg(e.pitch)}°)${e.audio ? ' + Ton' : ''}${e.media ? ' + '+e.media.type.split('/')[0] : ''}`);
    }
  }
}

// ---------- grid / crop ----------
async function needSharp() {
  return (await loadSharp()) ?? die('Für Vorschauen wird „sharp“ benötigt (npm i sharp). Positionen gehen auch ohne: Panorama ansehen und Grad schätzen.');
}

async function grid(src,out = 'raster.png') {
  const sharp = await needSharp();
  const W = 2400, H = 1200;
  const lines = [];
  for (let d = -180; d <= 180; d += 30) {
    const x = Math.min(W-1,uvFromAngles(d*Math.PI/180,0).u*W || (d === 180 ? W-1 : 0));
    const color = d === 0 ? '#ffe600' : '#ff4040';
    lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${color}" stroke-width="2"/>`,
      `<text x="${x+4}" y="22" fill="${color}" font-size="20" font-family="sans-serif" stroke="#000" stroke-width="3" paint-order="stroke">${d}°</text>`);
  }
  for (let d = -60; d <= 60; d += 30) {
    const y = uvFromAngles(0,d*Math.PI/180).v*H;
    lines.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#40c8ff" stroke-width="${d ? 2 : 3}"/>`,
      `<text x="6" y="${y-6}" fill="#40c8ff" font-size="20" font-family="sans-serif" stroke="#000" stroke-width="3" paint-order="stroke">${d > 0 ? '+' : ''}${d}°</text>`);
  }
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${lines.join('')}</svg>`);
  await sharp(src).resize(W,H,{fit:'fill'}).composite([{input:svg}]).png().toFile(out);
  console.log(`Rastervorschau: ${out} – senkrechte Linien = yaw, waagerechte = pitch (Grad).`);
}

async function crop(src,{yaw = 0,pitch = 0,fov = 60,out = 'ausschnitt.png'}) {
  const sharp = await needSharp();
  const img = sharp(src);
  const meta = await img.metadata();
  const scaleDown = Math.min(1,6000/meta.width);
  const W = Math.round(meta.width*scaleDown), H = Math.round(meta.height*scaleDown);
  const {data} = await img.resize(W,H,{fit:'fill'}).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const S = 900, view = Buffer.alloc(S*S*3);
  // gleiche Kamera wie camera() im Studio
  const y0 = yaw*Math.PI/180, p0 = pitch*Math.PI/180;
  const cy = Math.cos(y0), sy = Math.sin(y0), cp = Math.cos(p0), sp = Math.sin(p0);
  const right = [cy,0,-sy], up = [-sy*sp,cp,-cy*sp], fwd = [sy*cp,sp,cy*cp];
  const scale = Math.tan(fov*Math.PI/360);
  for (let j = 0; j < S; j++) {
    const v = (1-2*(j+.5)/S)*scale;
    for (let i = 0; i < S; i++) {
      const u = (2*(i+.5)/S-1)*scale;
      const d = fwd.map((n,k) => n+right[k]*u+up[k]*v);
      const a = Math.atan2(d[0],d[2]), b = Math.atan2(d[1],Math.hypot(d[0],d[2]));
      const {u:tu,v:tv} = uvFromAngles(a,b);
      const x = Math.min(W-1,Math.floor(tu*W)), y = Math.min(H-1,Math.max(0,Math.floor(tv*H)));
      data.copy(view,(j*S+i)*3,(y*W+x)*3,(y*W+x)*3+3);
    }
  }
  const c = S/2;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
    <path d="M${c-18} ${c}H${c+18}M${c} ${c-18}V${c+18}" stroke="#ffe600" stroke-width="2"/>
    <text x="10" y="26" fill="#ffe600" font-size="18" font-family="sans-serif" stroke="#000" stroke-width="3" paint-order="stroke">Mitte: yaw ${yaw}°, pitch ${pitch}°, Sichtfeld ${fov}°</text></svg>`);
  await sharp(view,{raw:{width:S,height:S,channels:3}}).composite([{input:svg}]).png().toFile(out);
  console.log(`Ausschnitt: ${out} – Bildbreite entspricht ${fov}°, Fadenkreuz = angegebene Richtung.`);
}

// ---------- main ----------
const [cmd,target,...rest] = process.argv.slice(2);
const flag = name => {const i = rest.indexOf(name); return i < 0 ? undefined : rest[i+1];};
const num = name => flag(name) === undefined ? undefined : Number(flag(name));
if (!cmd || !target) {
  console.log('Nutzung: node exkurs.mjs build PLAN.json [-o DATEI] | check DATEI | grid PANORAMA [-o PNG] | crop PANORAMA --yaw G [--pitch G] [--fov G] [-o PNG]');
  process.exit(1);
}
if (cmd === 'build') await build(target,flag('-o'));
else if (cmd === 'check') await check(target);
else if (cmd === 'grid') await grid(target,flag('-o'));
else if (cmd === 'crop') await crop(target,{yaw:num('--yaw'),pitch:num('--pitch'),fov:num('--fov'),out:flag('-o')});
else die('Unbekannter Befehl: '+cmd);
