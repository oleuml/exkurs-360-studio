const projectFileTypes = [{description:'Exkurs-Studio-Projekt',accept:{'application/vnd.exkurs-studio+json':['.exkurs'],'application/json':['.json']}}];
const writingProjects = new Set();
const projectRevision = project => project.revision ?? 1;
const fileVersion = file => ({size:file.size,lastModified:file.lastModified});
let fixedPathBlocked = false;
function isCrossOriginFrame() {
  if (!window.top || window.top === window) return false;
  try {return window.top.location.origin !== window.location.origin;}
  catch {return true;}
}
function supportsFixedPath() {
  return !fixedPathBlocked && window.isSecureContext && window.location.protocol !== 'file:' &&
    typeof window.showSaveFilePicker === 'function' && !isCrossOriginFrame();
}
function filePickerDenied(error) {
  return ['SecurityError','NotAllowedError','NotSupportedError'].includes(error?.name);
}

function setupInstallFileOffer() {
  const panel = $('pwa-file-offer');
  const message = $('pwa-file-offer-message');
  const choose = $('pwa-file-offer-choose');
  const dismiss = $('pwa-file-offer-dismiss');
  const key = supportsFixedPath() ? 'exkurs-file-setup-dismissed' : 'exkurs-file-help-dismissed';
  let dismissed = false;
  try {dismissed = localStorage.getItem(key) === '1';} catch {}

  function hide() {
    dismissed = true;
    panel.hidden = true;
    try {localStorage.setItem(key,'1');} catch {}
  }
  async function offer() {
    if (dismissed || !activeProject || activeProject.disk?.handle) return;
    const available = supportsFixedPath();
    choose.hidden = !available;
    dismiss.textContent = available ? 'Später' : 'Verstanden';
    message.textContent = available
      ? 'Lege einen festen Speicherort fest, um Änderungen immer in derselben Projektdatei zu speichern.'
      : 'Dieser Browser speichert Projekte intern. Für Dateien auf deiner Festplatte kannst du unter Exkursionen eine Kopie herunterladen.';
    panel.hidden = false;
    if (!available && !fixedPathBlocked && !isCrossOriginFrame() && navigator.brave?.isBrave) {
      const brave = await navigator.brave.isBrave().catch(() => false);
      if (brave && !panel.hidden) {
        message.textContent = 'Wenn deine Brave-Version den Schalter brave://flags/#file-system-access-api anbietet, kannst du dort den Dateizugriff aktivieren. Öffne Exkurs Studio nach dem Neustart erneut.';
      }
    }
  }

  choose.onclick = async () => {
    const project = activeProject;
    if (!project || choose.disabled) return;
    choose.disabled = true;
    try {
      await saveProjectOnDisk(project,{choose:true,report:text => {message.textContent = text;}});
      if (project.disk?.handle) hide();
    } finally {
      choose.disabled = false;
      choose.hidden = !supportsFixedPath();
    }
  };
  dismiss.onclick = hide;
  window.addEventListener('appinstalled',offer);
  if (navigator.standalone || window.matchMedia('(display-mode: standalone)').matches) offer();
}
function diskChangesPending(project) {
  return projectRevision(project) > (project.disk?.revision ?? project.downloadedRevision ?? 0);
}
function refreshDiskSave() {
  const toolbar = $('save-project-file');
  toolbar.hidden = !activeProject || !diskChangesPending(activeProject);
  toolbar.disabled = Boolean(activeProject && writingProjects.has(activeProject.id));
  const handle = activeProject?.disk?.handle;
  const direct = supportsFixedPath();
  const choose = $('set-project-file');
  choose.hidden = !direct;
  choose.textContent = handle ? 'Speicherort ändern' : 'Speicherort festlegen';
  const standaloneLink = $('open-editor-tab');
  standaloneLink.hidden = direct || !window.top || window.top === window;
  if (!standaloneLink.hidden) standaloneLink.href = window.location.href;
  $('project-file-location').textContent = direct ?
    (handle ? 'Verknüpfte Datei: '+handle.name : 'Wähle eine Datei als festen Speicherort für diese Exkursion.') :
    'In dieser Ansicht legt der Editor Projektdateien als Download ab.';
}

async function writeProjectFile(handle,snapshot) {
  const blob = await projectFile(snapshot);
  const writable = await handle.createWritable({mode:'exclusive'});
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
}
async function saveProjectOnDisk(project,{choose = false,report = status} = {}) {
  if (!project || writingProjects.has(project.id)) return;
  writingProjects.add(project.id);
  refreshDiskSave();
  const reportCurrent = text => {if (activeProject === project) report(text);};
  try {
    const direct = supportsFixedPath();
    let handle = direct && !choose ? project.disk?.handle : null;
    let accessDenied = fixedPathBlocked || isCrossOriginFrame();
    if (!handle && direct) {
      const options = {id:'exkurs-projects',types:projectFileTypes,suggestedName:fileTitle(project.tour.title).slice(0,100)+'.exkurs'};
      if (project.disk?.handle) options.startIn = project.disk.handle;
      try {
        handle = await window.showSaveFilePicker(options);
      } catch (error) {
        if (!filePickerDenied(error)) throw error;
        fixedPathBlocked = accessDenied = true;
      }
    } else if (handle) {
      try {
        const permission = handle.requestPermission ? await handle.requestPermission({mode:'readwrite'}) : 'granted';
        if (permission !== 'granted') handle = null;
      } catch (error) {
        if (!filePickerDenied(error)) throw error;
        handle = null;
      }
      if (!handle) accessDenied = true;
      const baseline = project.disk.version;
      if (handle && baseline) {
        const version = fileVersion(await handle.getFile());
        if (baseline.size !== version.size || baseline.lastModified !== version.lastModified) {
          throw Error('Die verknüpfte Datei wurde außerhalb dieses Projekts geändert. Öffne sie erneut oder wähle unter Exkursionen einen anderen Speicherort.');
        }
      }
    }
    const revision = projectRevision(project);
    const snapshot = structuredClone(project.tour);
    reportCurrent('Projektdatei wird geschrieben …');
    if (handle) {
      await writeProjectFile(handle,snapshot);
      const file = await handle.getFile().catch(() => null);
      project.disk = {handle,revision,version:file ? fileVersion(file) : null};
      reportCurrent('In '+handle.name+' gespeichert.');
    } else {
      downloadExport(await projectFile(snapshot),fileTitle(snapshot.title)+'.exkurs');
      project.downloadedRevision = revision;
      reportCurrent(accessDenied ? 'Dateizugriff gesperrt. Die Projektdatei wird als Kopie heruntergeladen.' :
        'Download der Projektdatei gestartet.');
    }
    await persistProject(project);
  } catch (error) {
    if (error.name === 'AbortError') reportCurrent('Speichern abgebrochen.');
    else if (error.name === 'NotFoundError') reportCurrent('Die verknüpfte Datei wurde nicht gefunden. Wähle unter Exkursionen einen neuen Speicherort.');
    else reportCurrent(error.message || 'Die Projektdatei konnte nicht gespeichert werden.');
  } finally {
    writingProjects.delete(project.id);
    refreshDiskSave();
  }
}
$('save-project-file').onclick = () => saveProjectOnDisk(activeProject);
$('set-project-file').onclick = () => runProjectTask(() =>
  saveProjectOnDisk(activeProject,{choose:true,report:projectStatus}));
