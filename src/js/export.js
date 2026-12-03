function exportPage(title,payload) {
  const root = exportShell.cloneNode(true);
  root.querySelector('title').textContent = title || '360°-Exkursion';
  root.querySelector('body').classList.add('player','panorama-only');
  const placeholder = 'EXKURS_EXPORT_PAYLOAD';
  root.querySelector('#tour-data').textContent = placeholder;
  root.querySelector('#app').textContent = appSource;
  const markup = root.outerHTML;
  const start = markup.indexOf('>'+placeholder+'<')+1;
  const json = JSON.stringify(payload).replace(/</g,'\\u003c');
  return new Blob(['<!doctype html>\n',markup.slice(0,start),json,markup.slice(start+placeholder.length)],
    {type:'text/html;charset=utf-8'});
}
async function singleExport(snapshot) {
  delete snapshot.map;
  delete snapshot.route;
  for (const frame of snapshot.scenes) {
    delete frame.map;
    frame.media = await inlineAsset(frame.media);
    frame.ambient = await inlineAsset(frame.ambient);
    for (const entry of frame.stations) {
      entry.audio = await inlineAsset(entry.audio);
      entry.media = await inlineAsset(entry.media);
    }
  }
  return exportPage(snapshot.title,snapshot);
}
function downloadExport(blob,name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),60_000);
}
