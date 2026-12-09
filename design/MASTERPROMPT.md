# Nugget-Finder 1.0 – Design-Masterprompt („Apple-Look mit Wow“)

Verbindliche Vorgabe für jede Änderung an der Oberfläche. Ziel: Die App soll sich anfühlen wie eine
Apple-Erstanbieter-App (Karten, Wo ist?, Fitness) – ruhig, präzise, tief – und in drei Momenten
überraschen: beim Start, beim Übergang zur Karte und bei jeder Berührung.

## 1. Haltung
- **Inhalt vor Chrom.** Die Karte ist die Bühne, alles andere schwebt als Glas darüber.
- **Ein Akzent pro Fläche.** Petrol (`--tint`) führt, Gold gehört ausschließlich den Nuggets.
- **Bewegung erklärt, sie schmückt nicht.** Jede Animation hat eine Richtung (woher → wohin) und endet weich.
- **Ehrlich.** Ladefortschritt zeigt echte Schritte, keine Fantasieprozente.

## 2. Material & Tiefe
- Drei Ebenen: Karte (0) · Glas-Bedienelemente (1: Leiste, Tab-Bar, Kartenknöpfe) · Sheets/Modals (2).
- Glas: `saturate(180%) blur(28–40px)`, halbtransparente Fläche, 0,5-px-Innenkante hell (`--glass-edge`),
  weicher, großer Schatten. Im Dunkeln: Innenkante 8 % Weiß, Schatten tiefer.
- Karten (Cards) im Sheet: volle Fläche `--bg-elev`, Radius 18 px, Schatten zweistufig (Kontakt + Streuung).
- Ecken: kontinuierlich wirkend – 12 (Knöpfe) · 14 (Felder) · 18 (Karten) · 22 (Sheets) · 28 (Startsymbol-Raster).

## 3. Typografie
- Systemschrift (SF Pro auf Apple-Geräten). Große Titel 32/34 px, Gewicht 700, Laufweite −0,025 em.
- Zahlen immer `tabular-nums`. Überzeilen (Datum, Kontext) 12–13 px, Versalien, +0,04 em.
- Knopftexte bleiben einzeilig; lieber Icon weglassen als umbrechen.

## 4. Farbe
- Hell: Hintergrund `#f2f2f7`, Karten weiß. Dunkel: echtes Schwarz, Karten `#1c1c1e`.
- Petrol-Verlauf nur für Markenmomente (Startbildschirm, Haupt-CTA): `#14857c → #0a4f4b`.
- Gold-Verlauf (`#ffd36b → #f0a81f`) ausschließlich für Nugget-Bezug und den Fortschritts-Glanz.

## 5. Bewegung
- Standardkurve `cubic-bezier(.32,.72,0,1)` (iOS-Sheet), Dauer 350–550 ms.
- Federnde Rückmeldung bei Berührung: `scale(.97)` in 120 ms, zurück mit leichter Feder.
- Inhalte im Sheet erscheinen gestaffelt: 24 ms Versatz je Block, 8 px von unten, max. 8 Blöcke.
- Immer `prefers-reduced-motion` respektieren: dann nur Überblendungen, keine Bewegung.

## 6. Startbildschirm (das erste „Wow“)
1. **Bühne:** Markenfarbiges Polarlicht – zwei bis drei weiche Farbwolken (Petrol, Türkis, ein Hauch Gold),
   die langsam driften, darüber ein feines Sechseck-Raster (das Nugget-Motiv), das zum Rand ausblendet.
2. **Symbol:** App-Symbol federt hinein (0,8 → 1), ein Glanzstreif läuft einmal diagonal darüber,
   dahinter ein atmender Lichthof.
3. **Wortmarke:** „Nugget-**Finder**“ (Finder in Gold), darunter Region in ruhigem Grau.
4. **Ladebalken:** Kapsel 240 × 6 px, Füllung Petrol → Türkis → Gold, darauf ein wandernder Glanz;
   rechts daneben Prozent in Tabellenziffern; darunter der aktuelle Schritt, der weich überblendet.
   Fortschritt folgt den echten Ladeschritten und kriecht dazwischen sanft weiter, ohne den nächsten
   Schritt zu überholen. Alles, was sich ständig bewegt, läuft auf dem Compositor (transform/opacity),
   damit es auch bei voller Rechenlast flüssig bleibt.
5. **Ende:** Balken füllt sich, Haken erscheint, dann hebt sich das Symbol leicht an und die Bühne blendet
   aus – die Karte schärft sich dabei aus einer Unschärfe heraus und zoomt minimal heran (zweites „Wow“).
6. **Fehler:** Balken verschwindet, klare Meldung, „Erneut versuchen“ als gefüllter Knopf.

## 7. Bedienelemente
- **Tab-Bar:** Glas, aktiver Tab mit weicher Kapsel hinter dem Symbol, die zum neuen Tab gleitet.
- **Kartenknöpfe & Legende:** Glas-Kapseln, 0,5-px-Kante, gleiche Schattenfamilie.
- **Knöpfe:** gefüllt (Petrol), getönt (Petrol 12 %), schlicht. Mindesthöhe 44 px.
- **Sheet:** Greifer 36 × 5 px, Radius 22 px oben, gestaffelter Inhaltseinstieg.

## 8. Qualitätsprüfung vor jeder Veröffentlichung
- Screenshots bei 390 × 844 (hell/dunkel), 430 × 932 und 1280 × 800.
- Startbildschirm in drei Phasen (früh, Mitte, Abschluss) ansehen.
- Konsole ohne neue Fehler; Service-Worker-Version erhöht.

## 9. Simulation (Pflicht vor jeder Veröffentlichung)
`design/qa-sim.py` spielt 13 Abläufe durch (Heute, Gebiete, Gebietsdetail, Mission, Mehr, Ebenen, Legende,
Tagesverlauf, Gebiet prüfen, Standort, Brain) und prüft je Bildschirm: Tippflächen ≥ 44 pt (sichtbar
oder unsichtbar erweitert), abgeschnittene Texte, Schrift < 11 px, Überlauf, Konsolenfehler, Escape schließt Dialoge.
Aufruf: `python3 design/qa-sim.py 390 844 light m` (Server auf Port 8765), dazu `1280 800 dark d`.
