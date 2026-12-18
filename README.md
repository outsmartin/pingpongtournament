# 🏓 Tischtennis-Turnier · Berliner System

Eine eigenständige Turniersoftware für Tischtennis im **Berliner System** (Schweizer-System-Variante) — komplett ohne Server, läuft direkt im Browser.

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
- **Export/Import** des Turniers als JSON, Tabelle als CSV, Druckansicht
- Turnierdaten werden automatisch im Browser (`localStorage`) gespeichert

## Benutzung

Einfach `index.html` im Browser öffnen — kein Build, keine Abhängigkeiten, kein Server.

Alternativ lokal servieren:

```bash
npx serve .
```

## Rundenempfehlung

Etwa die halbe Spielerzahl (5 Runden bei 8–12 Spielern), damit am Ende ein eindeutiger Sieger feststeht.

## Tests

Die Paarungslogik (`js/berliner.js`) ist als eigenständiges Modul umgesetzt und mit Node-Tests abgesichert:

```bash
node test/berliner.test.js
```

Geprüft werden u. a.: vollständige Runden (jeder Spieler genau ein Spiel bzw. ein Freilos), keine Wiederholungspaarungen über das ganze Turnier, korrekte Punktekaskade bei ungeraden Gruppen, Buchholz-Wertung und Freilos-Wertung.

## Projektstruktur

```
index.html          Weboberfläche
css/styles.css      Styling (inkl. Druckansicht)
js/berliner.js      Paarungs- und Wertungslogik (Berliner System, framework-frei)
js/app.js           UI-Logik, Persistenz, Import/Export
test/               Node-Tests für die Turnierlogik
```
