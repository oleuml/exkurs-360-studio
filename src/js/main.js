async function init() {
  if (exported?.manifest) {
    message('Exkursion wird geladen …');
    try {tour = await readArchiveTour(exported.manifest);}
    catch {
      message('Die Tourdateien konnten nicht geladen werden. Öffne index.html über einen Webserver.');
      return;
    }
  } else if (!exported) await initProjectLibrary();
  current = tour.scenes[0]?.id;
  if (player && current) visitedScenes.add(current);
  render();
  loadMedia();
  if (!exported) {
    setupInstallFileOffer();
    setupAppUpdates();
    setupFileLaunch();
  }
}
init();
