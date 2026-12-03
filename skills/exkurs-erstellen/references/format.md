# Format der .exkurs.json (Version 1)

Maßgeblich ist `scripts/exkurs-format.js`: `projectJSON` schreibt das Format, `hydrateProject` prüft es.
Diese Seite fasst den Aufbau nur zusammen.

```text
{
  "format": "exkurs-studio-project",
  "version": 1,
  "tour": {
    "title": string,
    "map": Medium(image) | null,
    "route": { "<szeneA>:<szeneB>": [x, y] },   // optional: Knickpunkt der Routenlinie, 0..1
    "scenes": [{
      "id": ID, "name": string,
      "media": Medium(image|video),              // Pflicht
      "ambient": Medium(audio) | null,
      "map": [x, y] | null,                      // Position auf der Karte, 0..1
      "links": null | { "<zielSzenenID>": {"yaw": rad, "pitch": rad, "label"?: string} },
      "stations": [{
        "id": ID, "title": string, "text": string, "yaw": rad, "pitch": rad,
        "audio": Medium(audio) | null, "media": Medium(image|video) | null,
        "display"?: {"symbol": bool, "number": bool, "title": bool}
      }]
    }]
  }
}
Medium = {"name": string, "type": MIME, "url": "data:<MIME>;base64,…"}
ID     = /^[a-z0-9][a-z0-9_-]*$/i, eindeutig (Szenen global, Stationen je Szene)
```

- `links: null` bedeutet automatisch. Das Studio setzt dann Pfeile zur vorigen Szene (yaw −0,52) und zur
  nächsten (yaw +0,52), jeweils mit pitch −0,28.
- Winkel stehen in Radiant und folgen dem Shader des Studios:
  `u = fract(0,5 + yaw/2π)`, `v = 0,5 − pitch/π`.
  Bildmitte = yaw 0, nach rechts positiv, nach oben positiv. pitch liegt zwischen −1,54 und 1,54.
- Ohne `display` gilt Symbol + Titel.
