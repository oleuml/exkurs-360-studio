function openStation(item) {
  $('dialog-title').textContent = item.title;
  const content = $('dialog-content');
  closeStationMedia();
  if (media instanceof HTMLVideoElement) media.pause();
  if (item.audio) {
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.src = mediaURL(item.audio);
    content.append(audio);
    watchStationTrack(audio);
    audio.addEventListener('ended',() => {
      if (dialog.open && stationTracks.has(audio)) completeStation(item);
    });
  }
  if (item.text) {
    const p = document.createElement('p');
    p.textContent = item.text;
    content.append(p);
  }
  if (item.media) {
    const node = document.createElement(isVideo(item.media) ? 'video' : 'img');
    node.src = mediaURL(item.media);
    if (isVideo(item.media)) { node.controls = node.playsInline = true; }
    else node.alt = item.title;
    content.append(node);
  }
  if (!content.childElementCount) {
    const p = document.createElement('p');
    p.textContent = 'Zu dieser Station sind noch keine Inhalte hinterlegt.';
    content.append(p);
  }
  renderStationProgress(item);
  if (!dialog.open) dialog.showModal();
  content.querySelector('audio')?.play().catch(syncAmbientVolume);
  startAmbient();
}
function renderStationProgress(item) {
  const holder = $('station-progress');
  holder.replaceChildren();
  holder.hidden = !player;
  if (!player) return;
  if (!stationDone(item) && !item.audio) {
    holder.append(button('Station abschließen','primary',() => completeStation(item)));
  } else {
    const info = document.createElement('p');
    info.textContent = stationDone(item) ? '✓ Station abgeschlossen' : 'Höre den Ton bis zum Ende, um die Station abzuschließen.';
    holder.append(info);
  }
}
function watchStationTrack(track) {
  stationTracks.add(track);
  for (const event of ['play','playing','pause','ended','waiting','seeking','seeked','volumechange','error']) {
    track.addEventListener(event,syncAmbientVolume);
  }
}
function closeStationMedia() {
  for (const track of $('dialog-content').querySelectorAll('audio,video')) track.pause();
  stationTracks.clear();
  $('dialog-content').replaceChildren();
  syncAmbientVolume();
}
dialog.onclose = () => {
  if (dialog.open) return;
  closeStationMedia();
  schedule();
};
$('close-dialog').onclick = () => dialog.close();
