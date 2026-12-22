# 🏓 Tischtennis-Turnier

Eine eigenständige Turniersoftware für Tischtennis mit **12 Turnierformaten** — vom Berliner System über K.o.-Systeme und Gruppenphasen bis zur Leiter. Der Offline-Modus läuft direkt im Browser; optional können Ergebnisse über eine **serverlose WebRTC-Direktverbindung** auf weitere Geräte übertragen werden.

## Features

- **Turnier-Setup**: Name, Format, Rundenzahl, Spielerliste (Reihenfolge = Setzliste)
- **Auswahlhilfe**: Empfehlung nach Spielerzahl, verfügbarer Zeit, Tischanzahl und Spieldauer; Format und Rundenzahl lassen sich direkt übernehmen
- **12 Turnierformate** (Details siehe [Formate und Rundenempfehlung](#formate-und-rundenempfehlung)):
  - **Berliner System** — Paarung nach Punktgruppen mit Freilos-Regel
  - **Jeder gegen jeden** — komplettes Rundenturnier
  - **Schweizer System** — Paarung nach Punkten, Sonneborn-Berger-Feinkriterium
  - **K.o.-System** — geseedeter Baum mit Freilosen, optional mit Trostrunde
  - **Doppel-K.o.** — Gewinner- und Verlierer-Baum, Ausscheiden nach zweiter Niederlage
  - **Gruppen + K.o.** — Schlangen-Setzliste, Gruppenphase, dann Finalrunde
  - **Gruppen-Medaillen** — Nur Gruppenphase, jede Gruppe vergibt eigene Medaillen 🥇🥈🥉
  - **Riesen-Rundenturnier (K.o.-Runden)** — große Vorrunde, dann Leistungsstufen als K.o.-Bäume
  - **Riesen-Rundenturnier (Gruppen)** — große Vorrunde, dann Leistungsstufen als Gruppen
  - **Leiter** — laufendes Kings-Table-Format mit Auf- und Abstieg
  - **Doppel** — feste Zweier-Teams, basierend auf Rundenturnier oder Berliner System
  - **Einzelspiel** — ein einzelnes Match zwischen zwei Spielern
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
- **Reduzierte, responsive Oberfläche**: drei Tabs, kompakter Header, einklappbare Optionen und Dialoge für Smartphone, Tablet und Desktop
- **Gut lesbare Typografie**: 17 px Basis auf allen Bildschirmgrößen, kräftige Kontraste und große Touch-Flächen
- **Datenschutz kompakt**: aufklappbare Hinweise zu lokaler Speicherung, fehlendem Tracking und optionaler Direktverbindung sowie einzeiliges Impressum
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

Die Oberfläche nutzt Bootstrap-Container, Grid, Navigation, Formulare und responsive Tabellen. Oben stehen **Teilen**, **Aktionen** und **Neu** als drei kompakte Werkzeuge bereit; JSON, CSV und Drucken sind im Aktionen-Menü gebündelt. Breite Tabellen werden horizontal scrollbar, statt Schrift und Ergebnisse zusammenzudrücken.

Die eigene Gestaltung in `css/styles.css` verwendet 17 px Basis auf allen Bildschirmgrößen, dunkle Sekundärtexte und mindestens 44 px hohe Buttons und Formularfelder. Bootstrap und seine MIT-Lizenz liegen unter `vendor/bootstrap/`.

## Datenschutz

Turnierdaten werden im Offline-/Host-Modus ausschließlich im `localStorage` des verwendeten Browsers gespeichert. Die App verwendet keine Cookies, Analyse- oder Werbedienste und lädt keine externen Schriften oder Skripte. Über JSON-Export und „Neu“ behalten Nutzer die Kontrolle über ihre lokalen Daten.

Die optionale Multiuser-Funktion überträgt Daten nur nach ausdrücklichem Start und erfolgreicher Kopplung direkt per WebRTC an die verbundenen Geräte. Dabei ist kein zentraler Turnier-Server erforderlich; ein optional selbst konfigurierter TURN-Server kann Verkehr weiterleiten. Die Kamera wird nur für das ausdrückliche Scannen von QR-Codes verwendet. Beim Online-Abruf der statischen Seite verarbeitet der jeweilige Webhoster technisch bedingt Verbindungsdaten wie die IP-Adresse. Diese Hinweise stehen auch im Datenschutz-Bereich der Oberfläche.

## Multiuser mit QR-Code (serverlos)

Der Host bleibt die alleinige Instanz für Änderungen. Zuschauer können Runde, Tabelle und Verlauf live ansehen, aber keine Ergebnisse eintragen, Runden abschließen oder Spieler hinzufügen.

1. Am Erfassungsgerät ein Turnier starten und oben **Teilen** öffnen.
2. **Turnier teilen (Host)** und danach **Handy per QR koppeln** wählen. Der Host zeigt den Offer-QR an.
3. Auf dem Handy **Teilen → Als Zuschauer verbinden → QR-Code scannen** wählen und den Offer-QR vom Host scannen.
4. Das Handy erstellt und zeigt einen **Antwort-QR**.
5. Am Host **Antwort-QR scannen** wählen und den Code vom Handy scannen. Danach steht die Direktverbindung; neue Ergebnisse erscheinen automatisch auf dem Handy.
6. Für jedes weitere Handy wird ein eigener Offer-/Antwort-QR-Durchlauf benötigt.

Die QR-Codes enthalten die WebRTC-Verbindungsinformationen in komprimierter Form (`Q1.`). Kleine Codes verwenden eine höhere QR-Fehlerkorrektur; bei sehr großen Netzwerkinformationen wird automatisch eine Variante mit größerer Kapazität versucht. Reicht auch diese nicht aus, erscheint ein Hinweis und der **Textcode** kann weiterhin kopiert und eingefügt werden. Die Textcode-Felder sind unter den jeweiligen QR-Codes eingeklappt.

Es gibt keinen Account und keinen Signaling-Server. Die Codes bitte nur an gewünschte Zuschauer weitergeben. Nach einem Neuladen des Host- oder Zuschauer-Tabs ist eine neue Kopplung nötig.

**Kamera und Grenzen:** Der Kamera-Zugriff benötigt **HTTPS oder localhost** und die ausdrückliche Erlaubnis im Browser. Auf iOS wird die Kamera direkt aus dem Scan-Button heraus gestartet. Die einfachste WebRTC-Verbindung besteht im selben WLAN. Der Host muss eingeschaltet bleiben und den Tab geöffnet lassen. Für Verbindungen über das Internet können STUN und gegebenenfalls TURN nötig sein; TURN relayed den Verkehr über einen Server. Standardmäßig sind keine externen ICE-Server konfiguriert. Optional kann vor dem Kopplen `globalThis.TT_ICE_SERVERS` mit einer eigenen ICE-Serverliste gesetzt werden; Zugangsdaten dafür gehören nicht ins Repository.

## Formate und Rundenempfehlung

**Berliner System:** Etwa die halbe Spielerzahl als Rundenzahl wählen (etwa 4–6 Runden bei 8–12 Spielern). Hier sind 1–30 Runden und Spielernachmeldungen während des Turniers möglich. Ein Freilos zählt als 3:0-Sieg.

**Jeder gegen jeden:** Die Rundenzahl wird automatisch berechnet: bei gerader Spielerzahl `Spieler − 1`, bei ungerader Spielerzahl genau `Spieler`. Jede Begegnung findet genau einmal statt. Bei ungerader Spielerzahl pausiert in jeder Runde ein anderer Spieler; diese Pause gibt keine Punkte und keine Sätze.

**Schweizer System:** Wie das Berliner System werden Spieler mit gleicher Punktzahl gepaart, ohne dass jemand ausscheidet. Im Unterschied zum Berliner System gibt es ein Sonneborn-Berger-Feinkriterium und das Freilos gibt einen Punkt, zählt aber nicht als 3:0-Sieg. Spielernachmeldungen sind möglich.

**K.o.-System:** Klassischer Ausscheidungsbaum. Die Setzliste bestimmt die Paarungen (Seed 1 gegen den letzten Seed usw.). Bei Spielerzahlen, die keine Zweierpotenz sind, erhalten die bestplatzierten Spieler Freilose. Optional kann eine **Trostrunde** für die Verlierer der ersten Runde aktiviert werden. Die Rundenzahl ergibt sich aus der nächsten Zweierpotenz.

**Doppel-K.o.:** Spieler scheiden erst nach der zweiten Niederlage aus. Es gibt einen Gewinner-Baum und einen Verlierer-Baum; das große Finale wird bei Bedarf wiederholt (Reset-Match).

**Gruppen + K.o.:** Die Spieler werden per **Schlangen-Setzliste** (alternativ: nach Rang oder Zufall) auf Gruppen verteilt — Standard ist etwa 4 Spieler pro Gruppe. Innerhalb jeder Gruppe spielt jeder gegen jeden (ITTF-Wertung: Sieg = 2 Matchpunkte, Niederlage = 1). Die besten 1–2 Spieler jeder Gruppe qualifizieren sich für eine gemeinsame K.o.-Finalrunde.

**Gruppen-Medaillen:** Wie Gruppen + K.o., aber ohne gemeinsame Finalrunde. Jede Gruppe spielt für sich und vergibt eigene Gold-, Silber- und Bronze-Medaillen (🥇🥈🥉 in der Tabelle).

**Riesen-Rundenturnier (K.o.-Runden / Gruppen):** Alle Spieler spielen zunächst eine große Rundenturnier-Vorrunde (jeder gegen jeden). Danach werden sie nach Platzierung in **Leistungsstufen** (Standard: 4 Spieler pro Stufe) aufgeteilt. Bei der K.o.-Variante spielt jede Stufe einen eigenen Ausscheidungsbaum, bei der Gruppen-Variante eine eigene kleine Gruppe.

**Leiter:** Laufendes Format ohne feste Runden. Spieler fordern einander heraus; der Gewinner tauscht bei einem Sieg den Platz mit dem Verlierer (Kings Table). Es gibt Sieg-/Niederlagen-Serien und die Möglichkeit, Spieler während des Betriebs hinzuzufügen oder zu entfernen.

**Doppel:** Feste Zweier-Teams treten gegeneinander an. Die Teams werden aus der Spielerliste gebildet (ein Team pro Zeile, Spieler mit `=` getrennt, z. B. `Anna Müller=Berta Schmidt`). Als zugrundeliegendes Format stehen **Jeder gegen jeden** und **Berliner System** zur Wahl.

**Einzelspiel:** Ein einzelnes Match zwischen genau zwei Spielern. Ideal für einzelne Herausforderungen oder Pausen-Spiele.

**Auswahlhilfe:** Die Schätzung verwendet die eingegebene Spielerzahl, verfügbare Minuten, Tischanzahl und Minuten pro Spiel. Reicht die Zeit für das vollständige Rundenturnier, wird **Jeder gegen jeden** empfohlen. Andernfalls schlägt die Hilfe das **Berliner System** mit einer passenden Rundenzahl vor. Reicht selbst eine Runde nicht, weist die Hilfe auf den zusätzlichen Zeit- oder Tischbedarf hin.

## Tests

Die Paarungs- und Formatlogik ist als eigenständige Module umgesetzt und mit Node-Tests abgesichert:

```bash
node test/berliner.test.js
node test/formats.test.js
node test/knockout.test.js
node test/groups.test.js
node test/swiss.test.js
node test/ladder-doubles.test.js
node test/multiuser.test.js
node test/qr.test.js
node test/layout.test.js
node test/app.smoke.js
```

Geprüft werden u. a. vollständige Runden, keine Wiederholungspaarungen, Freilos- und Buchholz-Wertung, Rundenturniere mit geradem und ungeradem Feld, K.o.-Bäume mit Seeding und Freilosen, Doppel-K.o.-Wertung, Schlangen-Setzliste und Gruppenwertung (inkl. direktem Vergleich), Qualifikanten-Auswahl, Schweizer Paarungen nach Punktgruppen mit Sonneborn-Berger, Leiter-Auf- und -Abstieg, Doppel-Team-Wertung, die Format-Empfehlung, WebRTC-Codeverarbeitung, QR-Erzeugung und jsQR-Decoding, Kamera-Loop, Synchronisation mit mehreren Zuschauern sowie die read-only-Zuschaueransicht.

Alle Node-Tests lassen sich gebündelt ausführen:

```bash
npm run test:unit
```

### Playwright-End-to-End-Tests und Screenshots

```bash
npm ci
npx playwright install chromium
npm run test:e2e
```

`npm test` führt beide Testarten aus. Die 16 Playwright-Szenarien umfassen 13 Turnier- und drei Layout-Tests. Die Turnier-Tests spielen alle 12 Formate über die echte Oberfläche bis zum Endstand. Die Leiter wird mit einer Herausforderung, Auf-/Abstieg und Tabellenprüfung getestet, da sie kein festes Turnierende hat. Ein zusätzliches Szenario deckt Finale und Reset-Match im Doppel-K.o. ab. Die Layout-Tests prüfen Setup, Aufklappbereiche, Aktionen-Menü, Multiuser-Dialog, mobile Werkzeuge und Footer.

Pro Format werden ein Start-Screenshot und ein Screenshot der Endtabelle unter `test-results/**/screenshots/` gespeichert; drei weitere Screenshots dokumentieren die neue Desktop- und Mobile-Gestaltung. Insgesamt entstehen 29 Screenshots. Der Workflow `.github/workflows/playwright.yml` führt Unit- und E2E-Tests bei Pushes, Pull Requests und manueller Auslösung aus. Screenshots und Testergebnisse werden auch bei Fehlern als GitHub-Artefakt `turnier-screenshots-*` für 14 Tage hochgeladen. Der lokale Testserver bindet ausschließlich an `127.0.0.1`.

Für Pull Requests aus demselben Repository veröffentlicht `.github/workflows/pr-screenshots.yml` nach jedem Testlauf die drei repräsentativen Layout-Screenshots direkt in einem PR-Kommentar. Ein markierter Kommentar wird bei jedem Lauf aktualisiert statt neu erstellt. Die Bilder liegen unter `docs/pr-screenshots/pr-<nummer>/` auf dem separaten Branch `vibe/pr-screenshots-<nummer>`; der Head-Branch des Pull Requests bleibt unverändert. Derselbe Workflow kann unter **Actions → PR-Screenshots veröffentlichen** manuell mit PR-Nummer und Run-ID gestartet werden.

## Projektstruktur

```
index.html          Weboberfläche
css/styles.css      Eigene Typografie, QR-Darstellung und Turnier-Stile
vendor/             Lokal eingebundene UI-, QR- und Kompressionsbibliotheken inkl. Lizenzen
js/berliner.js      Paarungs- und Wertungslogik (Berliner System, framework-frei)
js/formats.js       Format-Registry: alle 12 Formate, Labels, Beschreibungen, Rundenberechnung
js/knockout.js      K.o.-Systeme: Single/Double Elimination, Seeding, Freilose, Trostrunde
js/groups.js        Gruppenphase: Schlangen-Setzliste, Gruppenwertung, Qualifikanten, Stufen
js/swiss.js         Schweizer System: Paarung nach Punkten, Buchholz, Sonneborn-Berger
js/ladder.js        Leiter/Kings Table: Herausforderung, Auf-/Abstieg, Serien
js/doubles.js       Doppel: Teambildung, Team-Wertung
js/multiuser.js     Serverlose WebRTC-Kopplung und komprimiertes QR-Signaling
js/qr-view.js       Lokale QR-SVG-Erzeugung mit Overflow-Fallback
js/qr-scanner.js    Kamera-Zugriff und jsQR-Decoding
js/app.js           UI-Logik, Persistenz, Import/Export, QR-Dialoge und Live-Ansichten
playwright.config.js Playwright-Konfiguration und loopback-only Webserver
.github/workflows/  GitHub Actions für Unit-, E2E-Tests und Screenshot-Artefakte
test/               Node-Tests, Testserver und Playwright-Szenarien
```
