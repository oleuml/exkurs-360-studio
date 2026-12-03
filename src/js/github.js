function githubClient({repository,folder,token}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !/^[a-z0-9][a-z0-9._-]*$/i.test(folder)) {
    throw Error('Gib ein Repository im Format konto/repository und einen Ordnernamen an.');
  }
  const base = 'https://api.github.com/repos/'+repository.split('/').map(encodeURIComponent).join('/');
  async function request(path,method='GET',body,raw=false) {
    const response = await fetch(base+path,{
      method,redirect:'error',
      headers:{Accept:raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:body ? JSON.stringify(body) : undefined
    });
    if (!response.ok) {
      const errors = {
        401:'GitHub hat das Zugriffstoken abgelehnt.',
        403:'GitHub hat den Zugriff verweigert. Prüfe Token-Rechte und Branch-Schutz.',
        404:'Repository, Branch oder Git-Objekt nicht gefunden. Prüfe die Repository-Freigabe des Tokens.',
        409:'Der Branch konnte nicht aktualisiert werden. Prüfe, ob das Repository bereits einen ersten Commit enthält.',
        422:'GitHub hat die Änderung abgelehnt. Prüfe die Branch-Regeln und ob sich der Branch während des Uploads geändert hat.'
      };
      throw Error(errors[response.status] || 'GitHub meldet HTTP '+response.status+'.');
    }
    return raw ? response.blob() : response.json();
  }
  return request;
}
function checkGitHubFileSizes(files) {
  if ([...files.values()].some(blob => blob.size > 100*1024**2)) throw Error('GitHub akzeptiert hier höchstens 100 MiB pro Datei. Nutze das Archiv für größere Medien.');
}
async function githubHead(request) {
  const repo = await request('');
  const ref = repo.default_branch.split('/').map(encodeURIComponent).join('/');
  const head = await request('/git/ref/heads/'+ref);
  const before = await request('/git/commits/'+head.object.sha);
  const rootTree = await request('/git/trees/'+before.tree.sha);
  return {ref,head,baseTree:before.tree.sha,rootTree};
}
async function uploadGitHubFiles(request,files,report,prefix='') {
  checkGitHubFileSizes(files);
  const entries = [];
  for (const [path,blob] of files) {
    report('GitHub-Upload '+(entries.length+1)+' von '+files.size);
    const encoded = await dataURL(blob);
    const content = encoded.slice(encoded.indexOf(',')+1);
    const object = await request('/git/blobs','POST',{content,encoding:'base64'});
    entries.push({path:prefix+path,mode:'100644',type:'blob',sha:object.sha});
  }
  return entries;
}
async function commitGitHubTree(request,branch,tree,message) {
  const commit = await request('/git/commits','POST',{message,tree,parents:[branch.head.object.sha]});
  await request('/git/refs/heads/'+branch.ref,'PATCH',{sha:commit.sha,force:false});
  return commit.sha;
}
async function pushToGitHub(files,options) {
  const {repository,folder} = options;
  checkGitHubFileSizes(files);
  const request = githubClient(options);
  const branch = await githubHead(request);
  const {rootTree,baseTree} = branch;
  const docs = rootTree.tree.find(entry => entry.path === 'docs');
  if (docs && docs.type !== 'tree') throw Error('Der Pfad docs ist bereits durch eine Datei belegt.');
  if (docs) {
    const docsTree = await request('/git/trees/'+docs.sha);
    if (docsTree.tree.some(entry => entry.path === folder)) throw Error('Dieser Ordner existiert bereits. Wähle einen neuen Ordnernamen.');
  }
  const entries = await uploadGitHubFiles(request,files,exportStatus,'docs/'+folder+'/');
  const tree = await request('/git/trees','POST',{base_tree:baseTree,tree:entries});
  const sha = await commitGitHubTree(request,branch,tree.sha,'360°-Exkursion hinzufügen: '+folder);
  return 'https://github.com/'+repository+'/commit/'+sha;
}
$('github-form').onsubmit = event => {
  event.preventDefault();
  const options = {repository:$('github-repo').value.trim(),folder:$('github-folder').value.trim(),token:$('github-token').value.trim()};
  $('github-token').value = '';
  runExport(async snapshot => {
    const url = await pushToGitHub(await archiveFiles(snapshot),options);
    const link = $('github-result');
    link.href = url;
    link.hidden = false;
    exportStatus('Commit erstellt. Die Tour liegt im Ordner docs/'+options.folder+'.');
  });
};
const githubProjectRoot = 'exkurs-projekte';
async function githubProjectEntries(request,branch) {
  const root = branch.rootTree.tree.find(entry => entry.path === githubProjectRoot);
  if (!root) return [];
  if (root.type !== 'tree') throw Error('Der GitHub-Projektordner ist durch eine Datei belegt.');
  const tree = await request('/git/trees/'+root.sha);
  if (tree.truncated) throw Error('Die GitHub-Projektliste ist unvollständig.');
  return tree.tree;
}
async function githubProjectEntry(request,branch,folder) {
  return (await githubProjectEntries(request,branch)).find(entry => entry.path === folder) ?? null;
}
async function saveRemoteProject(snapshot,options,known) {
  const request = githubClient(options);
  const branch = await githubHead(request);
  const previous = await githubProjectEntry(request,branch,options.folder);
  const sameDestination = known?.repository.toLowerCase() === options.repository.toLowerCase() && known.folder === options.folder;
  if (previous && (previous.type !== 'tree' || !sameDestination || known.tree !== previous.sha)) {
    throw Error('Dieser Projektordner enthält einen anderen Stand. Lade ihn zuerst von GitHub oder wähle einen neuen Ordnernamen.');
  }
  if (!previous && sameDestination) throw Error('Der bekannte Projektordner fehlt auf GitHub. Wähle einen neuen Ordnernamen.');
  const files = await archiveFiles(snapshot,{project:true});
  const entries = await uploadGitHubFiles(request,files,projectStatus);
  const projectTree = await request('/git/trees','POST',{tree:entries});
  const path = githubProjectRoot+'/'+options.folder;
  const tree = await request('/git/trees','POST',{base_tree:branch.baseTree,tree:[{
    path,mode:'040000',type:'tree',sha:projectTree.sha
  }]});
  await commitGitHubTree(request,branch,tree.sha,'Exkurs-Studio-Projekt speichern: '+options.folder);
  return {repository:options.repository,folder:options.folder,tree:projectTree.sha};
}
async function loadRemoteProject(options) {
  const request = githubClient(options);
  const branch = await githubHead(request);
  const entry = await githubProjectEntry(request,branch,options.folder);
  if (entry?.type !== 'tree') throw Error('Der gewählte Projektordner wurde auf GitHub nicht gefunden.');
  const tree = await request('/git/trees/'+entry.sha+'?recursive=1');
  if (tree.truncated) throw Error('Die Projektdateiliste auf GitHub ist unvollständig.');
  const files = new Map(tree.tree.filter(file => file.type === 'blob' && file.mode === '100644')
    .map(file => [file.path,file.sha]));
  let loaded = 0;
  async function readAsset(path) {
    if (typeof path !== 'string' || !files.has(path)) throw Error('Eine Projektdatei fehlt auf GitHub.');
    projectStatus('GitHub-Dateien geladen: '+loaded);
    const blob = await request('/git/blobs/'+files.get(path),'GET',undefined,true);
    loaded++;
    return blob;
  }
  const readJSON = async path => JSON.parse(await (await readAsset(path)).text());
  const manifest = await readJSON('assets/tour.json');
  if (manifest.format !== 'exkurs-studio-project' || manifest.version !== 1 || !Array.isArray(manifest.scenes)) {
    throw Error('Der Ordner enthält kein bearbeitbares Exkurs-Studio-Projekt.');
  }
  const [positions,contents,route] = await Promise.all([
    readJSON(manifest.positions),readJSON(manifest.stations),readJSON(manifest.route)
  ]);
  const scenes = manifest.scenes.map(item => {
    const layout = positions.scenes[item.id];
    const byId = new Map(contents.scenes[item.id].map(entry => [entry.id,entry]));
    const stations = layout.stations.map(station => ({...station,...byId.get(station.id)}));
    return {...item,stations,links:layout.automatic ? null : layout.links,map:layout.map};
  });
  const project = await hydrateProject({
    title:manifest.title,scenes,map:route.customBackground ? route.background : null,route:route.savedBends
  },readAsset);
  return {project,remote:{repository:options.repository,folder:options.folder,tree:entry.sha}};
}
async function listRemoteProjects(options) {
  const request = githubClient({...options,folder:'project'});
  const branch = await githubHead(request);
  return (await githubProjectEntries(request,branch)).filter(entry =>
    entry.type === 'tree' && /^[a-z0-9][a-z0-9._-]*$/i.test(entry.path)).map(entry => entry.path)
    .sort((a,b) => a.localeCompare(b,'de'));
}
$('project-github-repo').oninput = () => $('remote-project-list').replaceChildren();
$('project-github-form').onsubmit = event => {
  event.preventDefault();
  if (projectBusy) return;
  const options = {
    repository:$('project-github-repo').value.trim(),folder:$('project-github-folder').value.trim(),
    token:$('project-github-token').value.trim()
  };
  if (!options.token) {projectStatus('Gib ein GitHub-Zugriffstoken ein.');return;}
  const action = event.submitter?.value;
  if (action !== 'list') $('project-github-token').value = '';
  runProjectTask(async () => {
    if (action === 'list') {
      const folders = await listRemoteProjects(options);
      $('remote-project-list').replaceChildren(...folders.map(folder => button(folder,'station-row',() => {
        $('project-github-folder').value = folder;
        $('project-github-form').requestSubmit($('github-load-project'));
      })));
      projectStatus(folders.length ? 'Wähle ein Projekt zum Öffnen.' : 'In diesem Repository sind noch keine Exkurs-Studio-Projekte gespeichert.');
    } else if (action === 'save') {
      const record = activeProject;
      record.remote = await saveRemoteProject(structuredClone(record.tour),options,record.remote);
      await persistProject(record);
      projectStatus('Projekt auf GitHub gespeichert.');
    } else {
      const {project,remote} = await loadRemoteProject(options);
      await addProject(project,remote);
      renderProjectList();
      projectStatus('GitHub-Projekt als lokale Exkursion geöffnet.');
    }
  });
};
