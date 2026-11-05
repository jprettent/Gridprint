# Druckbogen

Eine browserbasierte Static Web App zum maßgenauen Anordnen von Bildern und PDF-Seiten auf frei wählbaren Papierformaten.

## Enthalten

- Papierformate A3, A4 und A5 sowie eigene Größen
- Maße in mm, cm oder Pixel (Pixel entsprechen 300 DPI)
- frei definierbare Raster, Abstände und Druckränder
- separat ein- und ausblendbare Objekt- und Druckbereich-Rahmen in der Vorschau
- optional zentriertes, auf Vorder- und Rückseite identisch positioniertes Raster
- Import von PNG, JPG, WEBP, SVG und PDFs (PDF-Seite frei wählbar)
- mehrseitige PDF: Im Duplexmodus wird automatisch die Folgeseite als Rückseite verwendet
- Export als mehrseitiges PDF oder PNG/JPG bei 150, 300 oder 600 DPI
- anpassbare Schnittmarken: nur an der Raster-Außenkante oder an jeder Zelle, mit freier Länge, Abstand und Strichstärke
- 180°-Drehung der Rückseite für manuelles Wenden

Die Motive werden nur im Browser verarbeitet. Es gibt keine Datenbank und keinen Upload-Service.

## Lokal öffnen

Da es eine reine Static Site ist, genügt ein einfacher lokaler HTTP-Server im Projektordner. Zum Beispiel:

```powershell
python -m http.server 8080 --directory dist
```

Dann `http://localhost:8080` im Browser öffnen.

## Auf Netlify bereitstellen

1. Das Repository zu GitHub, GitLab oder Bitbucket pushen und in Netlify importieren.
2. Als Publish directory `dist` wählen. Einen Build-Befehl braucht das Projekt nicht.
3. Alternativ den Ordner `dist` direkt per Netlify Drop hochladen.

`netlify.toml` enthält die passende Publish-Konfiguration bereits.

## Druckhinweis

Beim PDF-Druck immer **Tatsächliche Größe** beziehungsweise **100 %** einstellen und keine automatische Seitenskalierung aktivieren. Im Duplexdruck den im Tool angezeigten Wendemodus ebenfalls im Druckdialog wählen. Die Zentrierungsoption berechnet beide Seiten anhand derselben Blattkoordinaten; bei manuellem Wiedereinlegen kann je nach Drucker zusätzlich die 180°-Option für die Rückseite nötig sein.
