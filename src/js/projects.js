const projectDialog = $('project-dialog');
let projectBusy = false;
function projectStatus(value) {$('project-status').textContent = value;}
function activateProject(project) {
  const previous = activeProject;
  activeProject = project;
  tour = project.tour;
  current = tour.scenes[0]?.id;
  selectedStation = null;
  editingRoute = false;
  completedStations.clear();
  visitedScenes.clear();
  if (dialog.open) dialog.close();
  setPlacement(null);
  showProgress('');
  render();
  loadMedia();
  if (previous && previous !== project) {
    release(previous.tour.map);
    for (const item of previous.tour.scenes) {
      release(item.media);
      release(item.ambient);
      for (const entry of item.stations) {release(entry.audio);release(entry.media);}
    }
  }
  $('save-status').textContent = 'Wird gespeichert …';
}
function addProject(projectTour,remote,localFile = null) {
  const record = createProject(projectTour,remote);
  if (localFile) record.disk = {...localFile,revision:record.revision};
  projectLibrary.set(record.id,record);
  activateProject(record);
  return persistProject(record,{select:true});
}
function newProject() {
  if (!activeProject || projectBusy) return;
  addProject(blank());
  if (projectDialog.open) projectDialog.close();
  $('tour-title').focus();
}
function renderProjectList() {
  const entries = [...projectLibrary.values()].sort((a,b) => b.updated-a.updated);
  $('project-list').replaceChildren(...entries.map(record => {
    const name = record.tour.title.trim() || 'Unbenannte Exkursion';
    const node = button('', 'scene-row', () => {
      if (projectBusy) return;
      if (activeProject !== record) {
        activateProject(record);
        persistProject(record,{select:true,write:false});
      }
      projectDialog.close();
    });
    const text = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = name;
    const count = document.createElement('small');
    count.textContent = record.tour.scenes.length === 1 ? '1 Szene' : record.tour.scenes.length+' Szenen';
    text.append(title,count);
    node.append(text);
    node.setAttribute('aria-current',String(activeProject === record));
    return node;
  }));
}
$('new-tour').onclick = $('new-project').onclick = newProject;
$('open-projects').onclick = () => {
  if (!activeProject) return;
  const remote = activeProject.remote;
  $('project-github-repo').value = remote?.repository ?? $('project-github-repo').value;
  $('project-github-folder').value = remote?.folder ?? fileTitle(tour.title.normalize('NFKD').replace(/[^\x00-\x7f]/g,'')).slice(0,80);
  projectStatus('');
  refreshDiskSave();
  $('remote-project-list').replaceChildren();
  renderProjectList();
  projectDialog.showModal();
};
$('close-projects').onclick = () => {if (!projectBusy) projectDialog.close();};
projectDialog.addEventListener('cancel',event => {if (projectBusy) event.preventDefault();});
projectDialog.addEventListener('close',() => {$('project-github-token').value = '';});
async function runProjectTask(work) {
  if (projectBusy) return;
  projectBusy = true;
  const fields = [...projectDialog.querySelectorAll('button,input')];
  for (const field of fields) field.disabled = true;
  projectStatus('Projekt wird verarbeitet …');
  try {await work();}
  catch (error) {projectStatus(error.message || 'Die Aktion ist fehlgeschlagen.');}
  finally {
    projectBusy = false;
    for (const field of fields) field.disabled = false;
  }
}
async function projectFile(snapshot) {
  return new Blob([await projectJSON(snapshot)],{type:'application/json'});
}
async function readProjectFile(file) {
  return readProjectText(await file.text());
}
$('download-project').onclick = () => runProjectTask(async () => {
  const snapshot = structuredClone(tour);
  downloadExport(await projectFile(snapshot),fileTitle(snapshot.title)+'.exkurs');
  projectStatus('Projektdatei gespeichert.');
});
async function openProjectHandle(handle) {
  const file = await handle.getFile();
  await addProject(await readProjectFile(file),null,{handle,version:fileVersion(file)});
}
// Bereits geöffnete, unveränderte Datei: vorhandene Exkursion weiterbearbeiten statt ein Duplikat anzulegen.
async function findProjectByHandle(handle) {
  const version = fileVersion(await handle.getFile());
  for (const project of projectLibrary.values()) {
    const disk = project.disk;
    if (!disk?.handle || disk.version?.size !== version.size || disk.version.lastModified !== version.lastModified) continue;
    if (await handle.isSameEntry(disk.handle).catch(() => false)) return project;
  }
  return null;
}
// Dateien, die das Betriebssystem per Doppelklick an die installierte App übergibt.
function setupFileLaunch() {
  window.launchQueue?.setConsumer(({files}) => {
    if (!files?.length) return;
    runProjectTask(async () => {
      for (const handle of files) {
        try {
          const known = await findProjectByHandle(handle);
          if (known) {
            if (known !== activeProject) activateProject(known);
            await persistProject(known,{select:true,write:false});
          } else await openProjectHandle(handle);
          status(handle.name+' geöffnet.');
        } catch (error) {
          status(handle.name+' konnte nicht geöffnet werden. '+(error.message || ''));
        }
      }
    });
  });
}
$('import-project').onclick = () => {
  if (!supportsFixedPath() || typeof window.showOpenFilePicker !== 'function') {
    $('project-file').click();
    return;
  }
  runProjectTask(async () => {
    try {
      const [handle] = await window.showOpenFilePicker({id:'exkurs-projects',types:projectFileTypes});
      await openProjectHandle(handle);
      renderProjectList();
      projectStatus('Projektdatei geöffnet. Änderungen lassen sich in derselben Datei speichern.');
    } catch (error) {
      if (filePickerDenied(error)) {
        fixedPathBlocked = true;
        refreshDiskSave();
        projectStatus('Der Browser blockiert den direkten Dateizugriff. Klicke erneut auf „Projektdatei öffnen“, um die Datei auszuwählen.');
      } else if (error.name === 'AbortError') projectStatus('Öffnen abgebrochen.');
      else throw error;
    }
  });
};
$('project-file').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  runProjectTask(async () => {
    await addProject(await readProjectFile(file));
    renderProjectList();
    projectStatus('Projektdatei als neue Exkursion geöffnet.');
  });
};
