# Exkurs Studio

Interaktive 360°-Exkursionen im Browser erstellen und exportieren.

```sh
npm run build   # baut src/ nach dist/
npm start       # baut und startet einen Webserver auf http://localhost:8360
```

- `src/` – Quellcode: `index.html`, `styles.css`, `js/`
- `src/static/` – wird unverändert nach `dist/` kopiert
- `src/static/demo.exkurs.json` – Beispielexkursion, die beim ersten Start automatisch geladen wird.
  Zum Austauschen durch eine andere Projektdatei ersetzen; ohne die Datei startet das Studio leer.
- `skills/exkurs-erstellen/` – Claude-Skill; `scripts/exkurs-format.js` nutzt auch das Studio

## Veröffentlichen

Jeder Push auf `main` aktualisiert die GitHub Page. Für eine neue Version des Skills `version` in
`.claude-plugin/plugin.json` anpassen, committen und den passenden Tag pushen. Das Release enthält den Skill als ZIP:

```sh
git tag v0.1.0
git push origin v0.1.0
```
