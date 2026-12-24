# Låtskanner

En webbapp för surfplattan när ni spelar Hitster. Kameran är alltid på: håll upp ett kort så spelas låten, och nästa kort startar nästa låt. Ingen behöver trycka på något mellan turerna.

Öppna: https://cfall88.github.io/latskanner/

## Så används den

1. Öppna adressen i Chrome på surfplattan, tryck **Starta spelet** och tillåt kameran.
2. Lägg eller ställ surfplattan mitt på bordet.
3. Håll upp ett kort med QR-koden mot kameran, ungefär 30 cm bort.

Lägg till den på hemskärmen från Chromes meny så öppnas den som en vanlig app.

Appen kan de två svenska lådorna: Hitster Sverige (`aaaa0044`) och Förläng festen (`aaaa0045`). Egna kort med en QR-kod till en YouTube-video fungerar också.

## Filer

- `index.html`, `app.js`, `rules.js`: appen
- `cards.json`: kortnummer och vilka YouTube-videor som hör till, med reserver
- `tools/match_cards.py`: tar fram `cards.json`. Körs under Actions, "Match cards". Där går det att ange fler lådor.
- `tools/test_rules.js`: test av när ett kort ska starta en låt

`vendor/jsQR.js` är [jsQR](https://github.com/cozmo/jsQR) (Apache 2.0). Projektet har ingen koppling till Hitster eller YouTube.
