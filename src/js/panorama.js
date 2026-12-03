const canvas = $('pano');
const gl = canvas.getContext('webgl',{alpha:false, antialias:false});
let texture, uniforms, media, textureReady = false, scratch, contextUnavailable = false;
let yaw = 0, pitch = 0, fov = 77;
let frame = 0;
function camera() {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  return {right:[cy,0,-sy], up:[-sy*sp,cp,-cy*sp], forward:[sy*cp,sp,cy*cp],
    scale:Math.tan(fov*Math.PI/360), aspect:viewport.clientWidth/Math.max(1,viewport.clientHeight)};
}
if (gl) {
  function shader(kind,source) {
    const value = gl.createShader(kind);
    gl.shaderSource(value,source);
    gl.compileShader(value);
    if (!gl.getShaderParameter(value,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(value));
    return value;
  }
  try {
    const program = gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,'attribute vec2 p; varying vec2 uv; void main(){uv=p;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
      precision mediump float;
      varying vec2 uv;
      uniform sampler2D pano;
      uniform vec3 right, up, forward;
      uniform vec2 spread;
      void main(){
        vec3 d=normalize(forward + right*uv.x*spread.x + up*uv.y*spread.y);
        vec2 st=vec2(fract(0.5+atan(d.x,d.z)/6.2831853),0.5-asin(clamp(d.y,-1.,1.))/3.14159265);
        gl_FragColor=texture2D(pano,st);
      }`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program,'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
    uniforms = Object.fromEntries(['right','up','forward','spread'].map(key => [key,gl.getUniformLocation(program,key)]));
  } catch (error) {
    console.error(error);
    contextUnavailable = true;
  }
}
function uploadTexture() {
  if (!gl || contextUnavailable || !media) return false;
  const width = media.videoWidth ?? media.naturalWidth;
  const height = media.videoHeight ?? media.naturalHeight;
  if (!width || !height) return false;
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let source = media;
  if (Math.max(width,height) > max) {
    scratch ??= document.createElement('canvas');
    const scale = max / Math.max(width,height);
    const w = Math.round(width*scale), h = Math.round(height*scale);
    if (scratch.width !== w || scratch.height !== h) {scratch.width = w; scratch.height = h;}
    scratch.getContext('2d').drawImage(media,0,0,w,h);
    source = scratch;
  }
  try {
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    textureReady = true;
    return true;
  } catch {
    textureReady = false;
    message('Das Panorama konnte nicht dargestellt werden.');
    return false;
  }
}
function schedule() {
  if (!frame) frame = requestAnimationFrame(draw);
}
let hotspots = [];
function drawPanorama(cam) {
  if (gl && !contextUnavailable) {
    const ratio = Math.min(2,window.devicePixelRatio || 1);
    const w = Math.max(1,Math.round(viewport.clientWidth*ratio)), h = Math.max(1,Math.round(viewport.clientHeight*ratio));
    if (canvas.width !== w || canvas.height !== h) {canvas.width = w; canvas.height = h;}
    gl.viewport(0,0,w,h);
    gl.clearColor(.09,.13,.11,1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (textureReady) {
      for(const key of ['right','up','forward']) gl.uniform3fv(uniforms[key],cam[key]);
      gl.uniform2f(uniforms.spread,cam.scale*cam.aspect,cam.scale);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
  }
}
function draw() {
  frame = 0;
  const cam = camera();
  const playing = media instanceof HTMLVideoElement && !media.paused && media.readyState >= 2;
  if (playing && uploadTexture()) schedule();
  drawPanorama(cam);
  for(const {node, yaw: angle, pitch: tilt} of hotspots) {
    const world = [Math.sin(angle)*Math.cos(tilt),Math.sin(tilt),Math.cos(angle)*Math.cos(tilt)];
    const dot = axis => world[0]*axis[0]+world[1]*axis[1]+world[2]*axis[2];
    const z = dot(cam.forward);
    const x = .5 + dot(cam.right)/(2*z*cam.scale*cam.aspect);
    const y = .5 - dot(cam.up)/(2*z*cam.scale);
    node.hidden = z <= 0 || x < .035 || x > .965 || y < .06 || y > .94;
    node.style.left = x*100+'%';
    node.style.top = y*100+'%';
    if (node.dataset.destination) {
      node.style.setProperty('--arrow-angle',clamp((.5-x)*42,-22,22)+'deg');
      node.classList.toggle('unlocking',!node.hidden && player && !dialog.open &&
        canLeave() && !visitedScenes.has(node.dataset.destination));
    }
  }
}
new ResizeObserver(schedule).observe(viewport);
function resetView() { yaw = pitch = 0; fov = 77; schedule(); }
function syncAmbientVolume() {
  const audible = [...stationTracks].some(track =>
    !track.paused && !track.ended && !track.muted && track.volume > 0 && track.readyState >= 3);
  ambient.volume = audible ? DUCKED_VOLUME : AMBIENT_VOLUME;
}
function startAmbient() {
  if (!ambientEnabled || !ambient.hasAttribute('src') || !ambient.paused) return;
  syncAmbientVolume();
  ambient.play().catch(updateVideoControls);
}
function loadAmbient() {
  ambient.pause();
  const item = scene()?.ambient;
  if (item) ambient.src = mediaURL(item);
  else ambient.removeAttribute('src');
  ambient.load();
  updateVideoControls();
  startAmbient();
}
for (const event of ['play','pause','error']) ambient.addEventListener(event,updateVideoControls);
function updateVideoControls() {
  const video = media instanceof HTMLVideoElement;
  const hasAmbient = ambient.hasAttribute('src');
  $('viewer-tools').classList.toggle('media-controls',video || hasAmbient);
  $('ambient-toggle').hidden = !hasAmbient;
  $('ambient-toggle').textContent = ambient.paused ? 'Umgebungston starten' : 'Umgebungston aus';
  $('video-play').hidden = $('video-sound').hidden = !video;
  if (!video) return;
  $('video-play').textContent = media.paused ? 'Abspielen' : 'Pause';
  $('video-sound').textContent = media.muted ? 'Ton an' : 'Ton aus';
}
let sceneTransition;
function clearSceneTransition() {
  sceneTransition?.remove();
  sceneTransition = null;
}
function startSceneTransition(destination) {
  clearSceneTransition();
  if (!textureReady ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  drawPanorama(camera());
  const snapshot = document.createElement('canvas');
  snapshot.width = canvas.width;
  snapshot.height = canvas.height;
  snapshot.getContext('2d').drawImage(canvas,0,0);
  snapshot.className = 'scene-transition';
  snapshot.setAttribute('aria-hidden','true');
  if (destination && !destination.hidden) {
    snapshot.style.transformOrigin = destination.style.left + ' ' + destination.style.top;
  }
  canvas.after(snapshot);
  sceneTransition = snapshot;
  const approach = snapshot.animate([
    {transform:'scale(1)',filter:'brightness(1)'},
    {transform:'scale(4)',filter:'brightness(0)'}
  ],{duration:300,easing:'ease-out',fill:'forwards'});
  return async () => {
    await approach.finished;
    if (sceneTransition !== snapshot) return;
    const fade = snapshot.animate([{opacity:1},{opacity:0}],
      {duration:300,easing:'ease-out',fill:'forwards'});
    await fade.finished;
    if (sceneTransition === snapshot) clearSceneTransition();
  };
}
function loadMedia(revealScene) {
  if (!revealScene) clearSceneTransition();
  loadAmbient();
  const version = ++loadVersion;
  if (media instanceof HTMLVideoElement) { media.pause(); media.removeAttribute('src'); media.load(); }
  media = null;
  textureReady = false;
  resetView();
  updateVideoControls();
  const item = scene()?.media;
  if (!item) { message('Füge ein 360°-Bild oder -Video hinzu.'); return; }
  if (!gl || contextUnavailable) {message('Für die 360°-Ansicht wird WebGL benötigt.');return;}
  message('Panorama wird geladen …');
  const node = isVideo(item) ? document.createElement('video') : new Image();
  media = node;
  const ready = () => {
    if (version !== loadVersion) return;
    if (uploadTexture()) {
      message('');
      revealScene?.();
    } else {
      clearSceneTransition();
    }
    schedule();
  };
  node.onerror = () => {
    if (version !== loadVersion) return;
    clearSceneTransition();
    message('Datei kann in diesem Browser nicht geöffnet werden.');
  };
  if (isVideo(item)) {
    node.muted = node.loop = node.playsInline = true;
    node.preload = 'auto';
    node.onloadeddata = ready;
    node.onplay = node.onpause = node.onvolumechange = () => {
      if (version !== loadVersion) return;
      updateVideoControls();
      schedule();
    };
  } else node.onload = ready;
  node.src = mediaURL(item);
  updateVideoControls();
}
