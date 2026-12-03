const $ = id => document.getElementById(id);
const exported = JSON.parse($('tour-data').textContent);
const appSource = exported ? null : $('app').textContent;
const exportShell = exported ? null : document.documentElement.cloneNode(true);
if (exportShell) {
  for (const element of exportShell.querySelectorAll('[data-pwa]')) element.remove();
}
let tour = exported && !exported.manifest ? exported : blank();
let current = tour.scenes[0]?.id;
let selectedStation = null;
let player = Boolean(exported);
const completedStations = new Map();
const visitedScenes = new Set();
let progressTimer;
let placement = null;
let editingRoute = false;
let loadVersion = 0;
let saveQueue = Promise.resolve();
const projectLibrary = new Map();
let activeProject = null;
const objectURLs = new WeakMap();
const viewport = $('viewport');
const dialog = $('station-dialog');
const ambient = document.createElement('audio');
ambient.loop = true;
ambient.preload = 'auto';
let ambientEnabled = true;
let stationTracks = new Set();
const AMBIENT_VOLUME = .65;
const DUCKED_VOLUME = .15;
const mediaURL = item => {
  if (!item) return '';
  if (item.url) return item.url;
  if (!objectURLs.has(item.blob)) objectURLs.set(item.blob,URL.createObjectURL(item.blob));
  return objectURLs.get(item.blob);
};
const release = item => {
  if (item?.blob && objectURLs.has(item.blob)) {
    URL.revokeObjectURL(objectURLs.get(item.blob));
    objectURLs.delete(item.blob);
  }
};
const isVideo = item => item?.type.startsWith('video/');
const scene = () => tour.scenes.find(item => item.id === current);
const station = () => scene()?.stations.find(item => item.id === selectedStation);
const index = () => tour.scenes.findIndex(item => item.id === current);
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
const button = (label, className, handler) => {
  const b = document.createElement('button');
  b.textContent = label;
  b.className = className;
  b.onclick = handler;
  return b;
};
const status = message => { $('notice').textContent = message; };
const message = value => {
  $('viewer-message').hidden = !value;
  $('viewer-message').firstElementChild.textContent = value;
};
