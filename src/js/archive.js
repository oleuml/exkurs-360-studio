const archiveTypes = {
  'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif','image/gif':'gif',
  'image/svg+xml':'svg','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov',
  'audio/mpeg':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','audio/aac':'aac','audio/flac':'flac'
};
async function archiveFiles(snapshot,{project = false} = {}) {
  const files = new Map();
  const writeJSON = (path,value) => files.set(path,new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}));
  async function storeAsset(item,stem) {
    if (!item) return null;
    const extension = archiveTypes[item.type] ?? item.name.match(/\.([a-z0-9]{1,8})$/i)?.[1].toLowerCase() ?? 'bin';
    const url = stem+'.'+extension;
    let blob = item.blob;
    if (!blob) {
      const response = await fetch(item.url);
      if (!response.ok) throw Error('Mediendatei fehlt: '+item.name);
      blob = await response.blob();
    }
    files.set(url,blob);
    return {name:item.name,type:item.type,url};
  }
  const positioned = snapshot.scenes.map((item,i) => ({
    item,point:item.map ?? [.12+.76*i/Math.max(1,snapshot.scenes.length-1),.52]
  }));
  const segments = mapSegments(positioned,snapshot.scenes);
  let background = await storeAsset(snapshot.map,'assets/karte/hintergrund');
  if (!background) {
    const svg = $('map-base').cloneNode(true);
    svg.removeAttribute('style');
    svg.removeAttribute('class');
    svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
    const url = 'assets/karte/schema.svg';
    files.set(url,new Blob([svg.outerHTML],{type:'image/svg+xml'}));
    background = {name:'Schematische Routenkarte',type:'image/svg+xml',url};
  }
  const route = {
    background,
    ...(project ? {customBackground:Boolean(snapshot.map),savedBends:snapshot.route ?? {}} : {}),
    scenes:positioned.map(({item,point:[x,y]}) => ({id:item.id,name:item.name,x,y})),
    connections:segments.map(segment => ({
      from:segment.from.item.id,to:segment.to.item.id,bidirectional:segment.bidirectional,
      bend:segmentBend(segment,snapshot)
    }))
  };
  const manifest = {version:1,...(project ? {format:'exkurs-studio-project'} : {}),title:snapshot.title,positions:'assets/positionen.json',
    stations:'assets/stationen/stationen.json',route:'assets/karte/route.json',scenes:[]};
  const layout = {scenes:{}};
  const stationContents = {scenes:{}};
  for (const [i,frame] of snapshot.scenes.entries()) {
    const dir = 'szene-'+(i+1);
    manifest.scenes.push({
      id:frame.id,name:frame.name,
      media:await storeAsset(frame.media,'assets/szenen/'+dir+'/panorama'),
      ambient:await storeAsset(frame.ambient,'assets/szenen/'+dir+'/umgebungston')
    });
    const stations = [];
    const content = [];
    for (const [j,entry] of frame.stations.entries()) {
      const stationDir = 'assets/stationen/'+dir+'/station-'+(j+1);
      const {id,yaw,pitch,display,title,text} = entry;
      stations.push({id,yaw,pitch,display});
      content.push({id,title,text,audio:await storeAsset(entry.audio,stationDir+'/ton'),
        media:await storeAsset(entry.media,stationDir+'/medium')});
    }
    const arrows = Object.fromEntries(links(frame,snapshot.scenes).map(({target,...point}) => [target.id,point]));
    layout.scenes[frame.id] = {stations,links:arrows,...(project ? {map:frame.map ?? null,automatic:frame.links === null} : {})};
    stationContents.scenes[frame.id] = content;
  }
  writeJSON(manifest.stations,stationContents);
  writeJSON(manifest.positions,layout);
  writeJSON(manifest.route,route);
  writeJSON('assets/tour.json',manifest);
  if (!project) files.set('index.html',exportPage(snapshot.title,{manifest:'assets/tour.json'}));
  return files;
}
async function readArchiveTour(path) {
  async function readJSON(url) {
    const response = await fetch(url);
    if (!response.ok) throw Error('Die Datei '+url+' konnte nicht geladen werden.');
    return response.json();
  }
  const manifest = await readJSON(path);
  const [layout,contents] = await Promise.all([readJSON(manifest.positions),readJSON(manifest.stations)]);
  const scenes = manifest.scenes.map(item => {
    const positioned = layout.scenes[item.id];
    const byId = new Map(contents.scenes[item.id].map(entry => [entry.id,entry]));
    const stations = positioned.stations.map(entry => ({...entry,...byId.get(entry.id)}));
    return {...item,links:positioned.links,stations};
  });
  return {title:manifest.title,scenes};
}
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({length:256},(_,value) => {
  for (let bit=0;bit<8;bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});
async function crc32(blob) {
  let crc = 0xffffffff;
  for await (const chunk of blob.stream()) for (const byte of chunk) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
async function makeZip(files) {
  const max = 0xffffffff;
  const local = [], central = [];
  let offset = 0, centralSize = 0;
  if (files.size >= 0xffff) throw Error('Zu viele Dateien für ZIP. Wähle TAR oder TAR.GZ.');
  for (const [path,blob] of files) {
    const name = encoder.encode(path);
    if (blob.size + offset + 30 + name.length >= max) throw Error('Das ZIP wäre größer als 4 GiB. Wähle TAR oder TAR.GZ.');
    const crc = await crc32(blob);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0,0x04034b50,true);
    head.setUint16(4,20,true);
    head.setUint16(6,0x800,true);
    head.setUint16(12,33,true);
    head.setUint32(14,crc,true);
    head.setUint32(18,blob.size,true);
    head.setUint32(22,blob.size,true);
    head.setUint16(26,name.length,true);
    local.push(head.buffer,name,blob);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0,0x02014b50,true);
    entry.setUint16(4,20,true);
    new Uint8Array(entry.buffer,6,26).set(new Uint8Array(head.buffer,4,26));
    entry.setUint32(42,offset,true);
    central.push(entry.buffer,name);
    offset += 30+name.length+blob.size;
    centralSize += 46+name.length;
  }
  if (offset+centralSize+22 >= max) throw Error('Das ZIP wäre größer als 4 GiB. Wähle TAR oder TAR.GZ.');
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.size,true);
  end.setUint16(10,files.size,true);
  end.setUint32(12,centralSize,true);
  end.setUint32(16,offset,true);
  return new Blob([...local,...central,end.buffer],{type:'application/zip'});
}
function makeTar(files) {
  const parts = [];
  const octal = (value,width) => value.toString(8).padStart(width-1,'0')+'\0';
  for (const [path,blob] of files) {
    const header = new Uint8Array(512);
    const write = (value,offset) => header.set(encoder.encode(value),offset);
    if (blob.size >= 8*1024**3) throw Error('Eine TAR-Datei darf hier höchstens 8 GiB pro Datei enthalten.');
    write(path,0);
    write(octal(0o644,8),100);
    write(octal(0,8),108);
    write(octal(0,8),116);
    write(octal(blob.size,12),124);
    write(octal(Math.floor(Date.now()/1000),12),136);
    header.fill(32,148,156);
    write('0',156);
    write('ustar\0'+'00',257);
    const sum = header.reduce((total,byte) => total+byte,0);
    write(octal(sum,7)+' ',148);
    parts.push(header,blob,new Uint8Array((512-blob.size%512)%512));
  }
  return new Blob([...parts,new Uint8Array(1024)],{type:'application/x-tar'});
}
