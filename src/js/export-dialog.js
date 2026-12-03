const exportDialog = $('export-dialog');
let exporting = false;
function exportStatus(value) {$('export-status').textContent = value;}
const fileTitle = value => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'') || 'exkursion';
$('export').onclick = () => {
  if (!tour.scenes.length) {status('Füge für den Export mindestens eine Szene hinzu.');return;}
  if (!$('github-folder').value) $('github-folder').value = fileTitle(tour.title.normalize('NFKD').replace(/[^\x00-\x7f]/g,'')).slice(0,80);
  exportStatus('');
  $('github-result').hidden = true;
  exportDialog.showModal();
};
$('close-export').onclick = () => {if (!exporting) exportDialog.close();};
exportDialog.addEventListener('cancel',event => {if (exporting) event.preventDefault();});
exportDialog.addEventListener('close',() => {$('github-token').value = '';});
async function runExport(work) {
  if (exporting) return;
  exporting = true;
  const buttons = [...exportDialog.querySelectorAll('button')];
  for (const node of buttons) node.disabled = true;
  exportStatus('Export wird vorbereitet …');
  $('github-result').hidden = true;
  try {await work(structuredClone(tour));}
  catch (error) {exportStatus(error.message || 'Der Export konnte nicht abgeschlossen werden.');}
  finally {
    exporting = false;
    for (const node of buttons) node.disabled = false;
  }
}
$('export-single').onclick = () => runExport(async snapshot => {
  downloadExport(await singleExport(snapshot),fileTitle(snapshot.title)+'.html');
  exportStatus('HTML-Datei heruntergeladen.');
});
$('export-dialog').querySelectorAll('[data-archive]').forEach(node => {
  node.onclick = () => runExport(async snapshot => {
    const format = node.dataset.archive;
    const files = await archiveFiles(snapshot);
    if (format === 'github') files.set('.nojekyll',new Blob());
    let archive;
    if (format === 'zip' || format === 'github') archive = await makeZip(files);
    else {
      archive = makeTar(files);
      if (format === 'tar.gz') {
        if (!globalThis.CompressionStream) throw Error('Dieser Browser unterstützt TAR.GZ nicht. Wähle TAR oder ZIP.');
        archive = await new Response(archive.stream().pipeThrough(new CompressionStream('gzip'))).blob();
      }
    }
    downloadExport(archive,fileTitle(snapshot.title)+(format === 'github' ? '-github.zip' : '.'+format));
    exportStatus('Archiv heruntergeladen.');
  });
});
