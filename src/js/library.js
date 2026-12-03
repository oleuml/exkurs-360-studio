const db = exported ? null : new Promise(resolve => {
  try {
    const request = indexedDB.open('exkurs-studio',2);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('projects')) database.createObjectStore('projects');
      database.createObjectStore('library',{keyPath:'id'});
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  } catch { resolve(null); }
});
function createProject(projectTour,remote = null) {
  return {id:uid(),tour:projectTour,updated:Date.now(),remote,revision:0};
}
// Beim ersten Start wird die mitgelieferte Beispielexkursion geladen, falls sie vorhanden ist.
async function loadDemo() {
  try {
    const response = await fetch('./demo.exkurs.json');
    if (response.ok) return await readProjectText(await response.text());
  } catch {
    // Ohne Webserver oder Demo-Datei startet das Studio mit einer leeren Exkursion.
  }
  return blank();
}
async function initProjectLibrary() {
  const database = await db;
  try {
    if (!database) throw Error();
    const [records,id] = await new Promise((resolve,reject) => {
      const tx = database.transaction(['projects','library'],'readwrite');
      const legacy = tx.objectStore('projects');
      const library = tx.objectStore('library');
      const old = legacy.get('current');
      const active = legacy.get('active-project');
      const all = library.getAll();
      let records, id;
      all.onsuccess = () => {
        records = all.result;
        if (!records.length && old.result) {
          const first = createProject(old.result);
          first.revision = 1;
          records.push(first);
          library.put(first);
        }
        if (!records.length) return;
        id = records.some(entry => entry.id === active.result) ? active.result : records[0].id;
        legacy.put(id,'active-project');
      };
      tx.oncomplete = () => resolve([records,id]);
      tx.onerror = tx.onabort = reject;
    });
    for (const record of records) projectLibrary.set(record.id,record);
    activeProject = projectLibrary.get(id);
    if (activeProject) $('save-status').textContent = 'Lokal gespeichert';
    else {
      activeProject = createProject(await loadDemo());
      projectLibrary.set(activeProject.id,activeProject);
      await persistProject(activeProject,{select:true});
    }
    tour = activeProject.tour;
  } catch {
    activeProject = createProject(await loadDemo());
    projectLibrary.set(activeProject.id,activeProject);
    tour = activeProject.tour;
    $('save-status').textContent = 'Lokaler Browserspeicher nicht verfügbar. Sichere Projekte als Datei.';
  }
}
function persistProject(project,{select = false,write = true} = {}) {
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    const database = await db;
    if (!database) throw Error();
    await new Promise((resolve,reject) => {
      const tx = database.transaction(['projects','library'],'readwrite');
      if (write) tx.objectStore('library').put(project);
      if (select) tx.objectStore('projects').put(project.id,'active-project');
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = reject;
    });
    if (activeProject === project) $('save-status').textContent = 'Lokal gespeichert';
    return true;
  }).catch(() => {
    if (activeProject === project) $('save-status').textContent = 'Lokales Speichern fehlgeschlagen. Sichere das Projekt als Datei.';
    return false;
  });
  return saveQueue;
}
function save() {
  if (!activeProject) return;
  activeProject.updated = Date.now();
  activeProject.revision = projectRevision(activeProject)+1;
  refreshDiskSave();
  $('save-status').textContent = 'Wird gespeichert …';
  return persistProject(activeProject);
}
