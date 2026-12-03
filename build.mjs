#!/usr/bin/env node
// Baut aus src/ das fertige Studio in dist/ (ohne Abhängigkeiten).
// CSS und JavaScript landen inline in index.html, weil der HTML-Export der App sie von dort übernimmt.
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';

const path = name => new URL(name,import.meta.url);
const read = name => readFile(path(name),'utf8');

// Alle Dateien teilen sich einen Gültigkeitsbereich; die Reihenfolge ist wichtig.
const scripts = [
  'state','library','panorama','hotspots','navigation','stations','map','editor',
  'projects','export','project-files','archive','export-dialog','github','updates','main'
];
// Das Projektformat teilt sich das Studio mit dem Skill „exkurs-erstellen“.
const format = (await read('skills/exkurs-erstellen/scripts/exkurs-format.js')).replace(/^export /gm,'');
const app = ["'use strict';",format,...await Promise.all(scripts.map(name => read('src/js/'+name+'.js')))].join('\n');

const parts = {styles:await read('src/styles.css'),'pwa-install':await read('src/js/pwa-install.js'),app};
const html = (await read('src/index.html')).replace(/\/\* build:([\w-]+) \*\//g,(_,name) => '\n'+parts[name]);

await rm(path('dist'),{recursive:true,force:true});
await mkdir(path('dist'));
await cp(path('src/static'),path('dist'),{recursive:true});
await writeFile(path('dist/index.html'),html);
console.log('dist/ gebaut ('+Math.round(html.length/1024)+' KB index.html)');
