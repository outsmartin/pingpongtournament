# 🏓 Tischtennis-Turnier · Berliner System

Eine eigenständige Turniersoftware für Tischtennis im **Berliner System** (Schweizer-System-Variante). Der Offline-Modus läuft direkt im Browser; optional können Ergebnisse über eine **serverlose WebRTC-Direktverbindung** auf weitere Geräte übertragen werden.

## Features

- **Turnier-Setup**: Name, Rundenzahl, Spielerliste (Reihenfolge = Setzliste)
- **Automatische Paarung nach Berliner System**:
  - Nach jeder Runde werden Spieler mit gleicher Punktzahl untereinander per Los gepaart
  - Kein Spieler trifft zweimal auf denselben Gegner
  - Kann eine Punktgruppe nicht vollständig intern paaren, steigt der schlechtestplatzierte Spieler in die nächsttiefere Gruppe ab
  - Bei ungeradem Feld erhält ein Spieler pro Runde ein **Freilos** (3:0 Sätze, zählt als Sieg) — bevorzugt der schwächste Spieler ohne vorheriges Freilos; nur wenn kein anderes Pairing mehr möglich ist, erhält ein Spieler ein zweites Freilos
- **Ergebniserfassung** pro Tisch (3:0, 3:1, 3:2 bzw. umgekehrt), Freilos automatisch gewertet
- **Livetabelle** mit Rangfolge nach **Punkte → Buchholz → Satzverhältnis → Setzposition**
- **Verlauf** aller Runden, Ergebnisse nachträglich korrigierbar (Tabelle rechnet sofort neu)
- **Spielernachmeldung** während des laufenden Turniers (Start mit 0 Punkten ab nächster Runde)
- **Multiuser ohne Server**: Ein Host erfasst zentral, mehrere Zuschauer empfangen den Stand direkt per WebRTC und sehen eine mobil optimierte read-only-Ansicht
- **QR-Kopplung**: Offer- und Antwort-Code werden als QR-Codes angezeigt und mit der Handykamera gescannt; Textcodes bleiben als Fallback erhalten
- **Bootstrap-Oberfläche**: responsive Navigation, Formulare und Tabellen für Smartphone, Tablet und Desktop
- **Gut lesbare Typografie**: 17 px Basis auf dem Handy, 18 px ab Tablet, kräftigere Kontraste und große Touch-Flächen
- **Export/Import** des Turniers als JSON, Tabelle als CSV, Druckansicht
- Turnierdaten werden im Offline-/Host-Modus automatisch im Browser (`localStorage`) gespeichert

## Benutzung

Einfach `index.html` im Browser öffnen — kein Build und keine externen Laufzeitdienste. **Bootstrap 5.3.9** sowie die Bibliotheken für QR-Erzeugung, QR-Decoding und Kompression sind lokal unter `vendor/` mitgeliefert; für den Offline-Modus ist kein Server nötig.

Alternativ lokal servieren:

```bash
npx serve .
```

Je nach Browser muss WebRTC über `localhost` oder HTTPS verfügbar sein. Das betrifft nur die Auslieferung der statischen Dateien, nicht die Turnier-Synchronisation.

## Darstellung für Mobile und Tablet

Die Oberfläche nutzt Bootstrap-Container, Grid, Navigation, Formulare und responsive Tabellen. Unterhalb des `lg`-Breakpoints lassen sich die Header-Aktionen über **Aktionen** ein- und ausblenden. Breite Tabellen werden horizontal scrollbar, statt Schrift und Ergebnisse zusammenzudrücken.

Die eigene Typografie-Schicht in `css/styles.css` verwendet 17 px Basis auf dem Handy und 18 px ab 768 px, dunkle Sekundärtexte, größere Überschriften sowie mindestens 44 px hohe Buttons und Formularfelder. Bootstrap und seine MIT-Lizenz liegen unter `vendor/bootstrap/`.

## Multiuser mit QR-Code (serverlos)

Der Host bleibt die alleinige Instanz für Änderungen. Zuschauer können Runde, Tabelle und Verlauf live ansehen, aber keine Ergebnisse eintragen, Runden abschließen oder Spieler hinzufügen.

1. Am Erfassungsgerät ein Turnier starten und den Tab **Multiuser** öffnen.
2. **Turnier teilen (Host)** und danach **Handy per QR koppeln** wählen. Der Host zeigt den Offer-QR an.
3. Auf dem Handy **Multiuser → Als Zuschauer verbinden → QR-Code scannen** wählen und den Offer-QR vom Host scannen.
4. Das Handy erstellt und zeigt einen **Antwort-QR**.
5. Am Host **Antwort-QR scannen** wählen und den Code vom Handy scannen. Danach steht die Direktverbindung; neue Ergebnisse erscheinen automatisch auf dem Handy.
6. Für jedes weitere Handy wird ein eigener Offer-/Antwort-QR-Durchlauf benötigt.

Die QR-Codes enthalten die WebRTC-Verbindungsinformationen in komprimierter Form (`Q1.`). Kleine Codes verwenden eine höhere QR-Fehlerkorrektur; bei sehr großen Netzwerkinformationen wird automatisch eine Variante mit größerer Kapazität versucht. Reicht auch diese nicht aus, erscheint ein Hinweis und der **Textcode** kann weiterhin kopiert und eingefügt werden. Die Textcode-Felder sind unter den jeweiligen QR-Codes eingeklappt.

Es gibt keinen Account und keinen Signaling-Server. Die Codes bitte nur an gewünschte Zuschauer weitergeben. Nach einem Neuladen des Host- oder Zuschauer-Tabs ist eine neue Kopplung nötig.

**Kamera und Grenzen:** Der Kamera-Zugriff benötigt **HTTPS oder localhost** und die ausdrückliche Erlaubnis im Browser. Auf iOS wird die Kamera direkt aus dem Scan-Button heraus gestartet. Die einfachste WebRTC-Verbindung besteht im selben WLAN. Der Host muss eingeschaltet bleiben und den Tab geöffnet lassen. Für Verbindungen über das Internet können STUN und gegebenenfalls TURN nötig sein; TURN relayed den Verkehr über einen Server. Standardmäßig sind keine externen ICE-Server konfiguriert. Optional kann vor dem Kopplen `globalThis.TT_ICE_SERVERS` mit einer eigenen ICE-Serverliste gesetzt werden; Zugangsdaten dafür gehören nicht ins Repository.

## Rundenempfehlung

Etwa die halbe Spielerzahl (5 Runden bei 8–12 Spielern), damit am Ende ein eindeutiger Sieger feststeht.

## Tests

Die Paarungslogik (`js/berliner.js`) ist als eigenständiges Modul umgesetzt und mit Node-Tests abgesichert:

```bash
node test/berliner.test.js
node test/multiuser.test.js
node test/qr.test.js
node test/app.smoke.js
```

Geprüft werden u. a. vollständige Runden, keine Wiederholungspaarungen, Freilos- und Buchholz-Wertung, WebRTC-Codeverarbeitung, QR-Erzeugung und jsQR-Decoding, Kamera-Loop, Synchronisation mit mehreren Zuschauern sowie die read-only-Zuschaueransicht.

## Projektstruktur

```
index.html          Weboberfläche
css/styles.css      Eigene Typografie, QR-Darstellung und Turnier-Stile
vendor/             Lokal eingebundene UI-, QR- und Kompressionsbibliotheken inkl. Lizenzen
js/berliner.js      Paarungs- und Wertungslogik (Berliner System, framework-frei)
js/multiuser.js     Serverlose WebRTC-Kopplung und komprimiertes QR-Signaling
js/qr-view.js       Lokale QR-SVG-Erzeugung mit Overflow-Fallback
js/qr-scanner.js    Kamera-Zugriff und jsQR-Decoding
js/app.js           UI-Logik, Persistenz, Import/Export, QR-Dialoge und Live-Ansichten
test/               Node-Tests für Turnierlogik, Multiuser, QR und UI
```
