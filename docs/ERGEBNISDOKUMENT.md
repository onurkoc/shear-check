# Ergebnisdokument – Entwurf und Umsetzungsplan

Freigegeben von Onur am 2026-12-03. Muster: RockWedge und GroundSlide
(Druckansicht des Browsers, «Als PDF speichern»).

## Entwurf

**Zweck:** Der Nachweis lässt sich mit allen Eingaben ablegen. Im CSV
fehlen Eingaben wie D_max, η_t und Näherungsstufe.

**Ansätze:** (1) Druckansicht – gewählt: keine neue Bibliothek, gleiches
Muster wie die anderen Apps. (2) PDF direkt erzeugen: Bibliothek nötig.
(3) Word: Bibliothek nötig, Formatierung je Programm anders.

**Inhalt (A4 hoch, immer hell, DE/EN, beide Normen):** Kopf mit freiwilligen
Feldern; Fazit; Eingaben; Grundlagen; Diagramm (SVG); Tabelle mit Fussnoten;
Rechengang des massgebenden Punkts; Anwendungsgrenzen; Validierung.

**Festlegungen:**

- Fazit: Querkraft und Biegung getrennt. «Erfüllt» nur, wenn beides
  erfüllt ist. EN: Biegung wird nicht nachgewiesen, das steht im Fazit.
- Tabelle: bis 50 Punkte alle; darüber die 50 grössten η und alle Punkte
  mit überschrittener Biegung oder ohne Nachweis, mit Vermerk.
- Diagramm: Nummern an Punkten mit η > 1 oder m_d > m_Rd (Stern), höchstens
  25, mit Vermerk.
- Seitennamen freiwillig: «aussen (M < 0)» statt «Zug bei M < 0».
- Felder werden nicht gespeichert und nicht gesendet.
- Nicht-Ziele: Rechnung ändern (O5 danach separat umgesetzt), Datei selbst
  schreiben, Ctrl+P (druckt weiterhin die Seite).

## Umsetzung

1. `app/result_document.js`: `build_document()`, `select_points()`,
   `rich_text()` ohne DOM; `tests/result_document.test.js` zuerst.
2. `side_text(side, t, names)` in `app/i18n.js`, verwendet in Tabelle,
   Hinweisen, Diagramm.
3. `draw.js`: `figure(..., { names, labels })`.
4. `app/print_doc.js`, `index.html`, `style.css`: Druckansicht, Felder,
   Knopf (nur mit Ergebnis und Lastpunkten).
5. `tsc`, `node --test`, ein Browser-Check mit PDF.

**Prüfschwerpunkte:** über 50 Punkte; Stufe 2 mit m_d > m_Rd; V_Rd,c = 0
(η = ∞); Projektname mit «_» oder «12.9» bleibt unverändert; dunkles Theme.
