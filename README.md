# Nugget-Finder

Web-App für Haustür-Fundraising: Gebiete, Kampagnenplanung (Harz-Endspurt), Laufweg und Bestand.
Läuft als statische Seite auf GitHub Pages und lässt sich auf dem Handy wie eine App installieren
(Safari: Teilen → „Zum Home-Bildschirm“).

- `index.html` – die App (Fassung 1.0, Region Magdeburg-Börde-Harz)
- `gzn6.js`, `gzn5.js` – Entpacker für die Datenpakete
- `areas.gz.wasm`, `units.gz.wasm` – Gebiets- und Adressdaten
- `t/` – Kartenkacheln (Protomaps, OpenStreetMap)
- `vendor/` – MapLibre GL 4.7.1
- `sw.js`, `manifest.webmanifest` – Offline-Speicher und App-Symbol

Gemeinsame Daten (Firmen-App-Importe, Tagesergebnisse) liegen nicht im Repo, sondern in Supabase hinter Anmeldung.
