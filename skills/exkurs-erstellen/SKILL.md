---
name: exkurs-erstellen
description: Führt Schritt für Schritt durch eine 360°-Exkursion (Szenen, Stationen, Ton, Bilder, Videos, Übergänge), verortet Stationen und Übergänge im Panorama und erzeugt eine .exkurs.json mit allen Medien als Base64, die das Exkurs Studio öffnet. Verwenden bei 360°-Exkursion, virtueller Rundgang, Exkurs Studio oder .exkurs.json, auch wenn das Wort Skill nicht fällt.
---

# 360°-Exkursion als .exkurs.json erstellen

Ergebnis ist **eine** Datei `<Titel>.exkurs.json`. Die Lehrkraft öffnet sie im Exkurs Studio unter
„Exkursionen → Projektdatei öffnen“ und bearbeitet dort weiter. Alle Medien stecken als
`data:`-URL (Base64) in der Datei.

Die Datei wird **nie von Hand geschrieben**. Sie entsteht immer mit `scripts/exkurs.mjs build`. Das Skript
nutzt `scripts/exkurs-format.js`, also denselben Code, mit dem auch das Studio speichert und öffnet.
Format-Details stehen in `references/format.md`, falls nötig.

## Ablauf

Stelle die Fragen im Gespräch nacheinander und in kleinen Portionen, nicht als langen Fragebogen. Was
schon gesagt oder hochgeladen wurde, fragst du nicht noch einmal. Fasse am Ende jeder Szene kurz zusammen.

### 1. Rahmen
- Titel der Exkursion (er wird auch der Dateiname)
- Wie viele Szenen, also Standorte mit je einem 360°-Panorama?
- In welcher Reihenfolge verläuft der Rundgang? Linear (1 → 2 → 3) oder mit Abzweigungen?
- Optional: eine eigene Übersichtskarte als Bild. Ohne Karte zeichnet das Studio eine schematische Route.

### 2. Pro Szene, sobald das Panorama hochgeladen ist
1. Name der Szene
2. Panorama prüfen: Ein Bild sollte equirektangulär sein (Seitenverhältnis 2:1). Weicht es deutlich ab,
   kurz nachfragen. Videos (mp4/webm) sind erlaubt. Ihren Inhalt kannst du aber nicht ansehen, darum dort
   die Positionen erfragen statt sie zu erkennen.
3. Optional ein Umgebungston (Audio, läuft in der Szene im Hintergrund)
4. **Stationen erkennen und vorschlagen**, siehe Abschnitt „Positionen finden“. Schlage passende Stellen
   im Bild vor („Ich sehe Kakaofrüchte am Stamm links, ungefähr −150°. Soll dort eine Station hin?“). Die
   Lehrkraft entscheidet.
5. Pro Station fragst du:
   - Titel und Text. Bei Bedarf hilfst du beim Formulieren, kindgerecht und in kurzen Sätzen.
   - Gibt es eine **Tonaufnahme** (z. B. vorgelesener Text)?
   - Gibt es ein **Bild oder Video** dazu?
   - Optional: Wie sieht die Markierung aus? Symbol, Nummer und/oder Titel. Standard ist Symbol + Titel.
6. **Übergänge**: zu welchen Szenen es von hier aus weitergeht und wo im Panorama der Pfeil sitzt (Weg, Tür,
   Durchgang). Erkenne einen sinnvollen Ort im Bild und lass ihn bestätigen. Optional bekommt der Pfeil eine
   Beschriftung („Zum Dorf“). Für einen einfachen linearen Rundgang genügt `"links": "auto"`: Das Studio
   setzt dann Pfeile zur vorigen und nächsten Szene.
   Gibt es den Weg in beide Richtungen, braucht auch die Zielszene einen Übergang zurück.

### 3. Bauen, prüfen, übergeben
1. Arbeitsordner anlegen und alle Dateien hineinkopieren oder dort referenzieren. Dann `plan.json`
   schreiben (Schema unten).
2. `node <skill>/scripts/exkurs.mjs build plan.json -o "<Titel>.exkurs.json"`
   Das Skript bettet die Medien ein, vergibt IDs und prüft die Datei anschließend mit dem Lesecode des Studios.
3. Die Zusammenfassung aus der Ausgabe kurz wiedergeben und die Datei der Lehrkraft übergeben. Dazu den
   Hinweis: im Exkurs Studio unter „Exkursionen → Projektdatei öffnen“ laden.
4. Bei großen Dateien (über ca. 50 MB): Videos kürzen oder Panoramen vorher verkleinern, z. B. auf 8192 px
   Breite. Base64 macht Dateien etwa ein Drittel größer.

## Positionen finden

Richtungen werden in **Grad** angegeben:
- `yaw_deg`: links und rechts. 0° ist die Bildmitte, rechts positiv, Bereich −180 bis 180.
- `pitch_deg`: oben und unten. 0° ist der Horizont, nach oben positiv.

Vorgehen bei Bild-Panoramen:
1. `node exkurs.mjs grid panorama.jpg -o raster.png` und das Ergebnis ansehen. Auf dem Bild liegt ein
   Gradraster: rote/gelbe Senkrechten für yaw, blaue Waagerechten für pitch.
2. Kandidaten am Raster ablesen. Stationen sind auffällige Dinge, über die sich etwas erzählen lässt.
   Übergänge sind Wege, Türen und Öffnungen in Richtung des nächsten Ortes.
3. Zum Feinjustieren `node exkurs.mjs crop panorama.jpg --yaw -150 --pitch 5 --fov 60 -o blick.png`.
   Das zeigt dieselbe Ansicht wie das Studio, mit Fadenkreuz in der Mitte. Liegt das Objekt neben dem
   Kreuz, Winkel anpassen und erneut prüfen. Die Bildbreite entspricht dem Sichtfeld, bei 60° also etwa
   15 Pixel pro Grad bei 900 px.
4. Den Pfeil eines Übergangs eher leicht unter den Horizont setzen (pitch −10° bis −25°), dort, wo der
   Weg beginnt.

`grid` und `crop` brauchen `sharp`. Fehlt es, liest du die Positionen direkt am Panorama ab:
x-Anteil × 360 − 180 = yaw, 90 − y-Anteil × 180 = pitch. Alternativ gibst du im Plan `u`/`v` (0–1) an.

Die Lehrkraft kann alle Positionen später im Studio per Ziehen korrigieren. Ein guter Vorschlag reicht,
Perfektion ist nicht nötig.

## plan.json

Dateipfade sind relativ zur plan.json oder absolut. Szenen-Verweise (`to`) dürfen id, Name oder Nummer
(ab 1) sein.

```json
{
  "title": "Vom Kakaobaum zum Dorf",
  "map": "karte.png",
  "scenes": [
    {
      "name": "Auf der Kakaoplantage",
      "media": "plantage.jpg",
      "ambient": "regenwald.mp3",
      "map": [0.19, 0.67],
      "links": [
        {"to": "Am Dorfbrunnen", "yaw_deg": 29, "pitch_deg": -13, "label": "Zum Dorf"}
      ],
      "stations": [
        {
          "title": "Kakaofrüchte",
          "text": "Die Früchte wachsen direkt am Stamm …",
          "yaw_deg": -150, "pitch_deg": 10,
          "audio": "kakaofruechte.m4a",
          "media": "fruchtquerschnitt.jpg",
          "display": {"symbol": true, "number": true, "title": true}
        }
      ]
    },
    {"name": "Am Dorfbrunnen", "media": "brunnen.jpg", "links": "auto", "stations": []}
  ]
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `title` | ja | Titel der Exkursion |
| `map` | nein | eigenes Kartenbild |
| `scenes[].media` | ja | Panorama (Bild oder Video) |
| `scenes[].ambient` | nein | Umgebungston |
| `scenes[].map` | nein | Position auf der Karte, `[x, y]` mit Werten von 0 bis 1 |
| `scenes[].links` | nein | `"auto"` (Standard) oder eine Liste von Übergängen |
| `stations[]` | – | `title`, `text`, Richtung; optional `audio`, `media`, `display`, `id` |

Statt `yaw_deg`/`pitch_deg` gehen auch `x`/`y` (Pixel im Panorama) oder `u`/`v` (Anteile von 0 bis 1).

Erlaubte Medien: Bilder (jpg, png, webp, avif, gif, svg), Videos (mp4, webm, mov) und Audio (mp3, wav,
ogg, m4a, aac, flac).

## Bestehende Datei ändern

`node exkurs.mjs check datei.exkurs.json` zeigt Szenen, Stationen und Winkel. Für kleine Änderungen liest
du die Datei mit `readProjectText` aus `exkurs-format.js` ein. Danach änderst du die Tour und schreibst sie
mit `projectJSON` zurück. Nie mit Textersetzung an den Base64-Daten arbeiten.
