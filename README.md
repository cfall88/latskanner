# Låtrouletten

Ett musikspel för en surfplatta mitt på bordet. Hjulet väljer en hemlig låt, låten spelas och spelaren placerar den rätt på sin tidslinje. Poängen räknas automatiskt.

Öppna: https://cfall88.github.io/latskanner/

## Så går det till

1. Skriv vilka som spelar och välj hur många poäng som krävs för att vinna.
2. Alla börjar med ett årtal på sin tidslinje.
3. Tryck på **Snurra**. Kulan stannar på en låt och musiken startar.
4. Tryck på plustecknet där låten passar in: före, mellan eller efter årtalen. Tryck på **Lås svaret**.
5. Rätt ger ett poäng och årtalet hamnar på tidslinjen. Sedan är det nästa spelares tur.

Lägg till sidan på hemskärmen från Chromes meny så öppnas den som en vanlig app. Spelet sparas, så det går att fortsätta om sidan stängs.

`skanna.html` är till för den som har de svenska Hitster-lådorna: kameran är alltid på, och varje nytt kort startar sin låt.

## Filer

- `index.html`, `roulette.js`, `game-rules.js`: spelet
- `music.js`: spelar låtarna via YouTubes egen spelare
- `songs.json`: låtlistan, byggd av `tools/songs.txt`
- `skanna.html`, `app.js`, `rules.js`, `cards.json`: kortskannern

## Ändra låtlistan

Lägg till en rad i `tools/songs.txt` (`år|artist|titel`, och `|s` på slutet om den är svensk). Kör sedan "Match songs" under Actions. Resultatet hamnar på grenen `data`; kopiera `songs.json` därifrån.

Året är när just den inspelningen gavs ut första gången. Årtalen är kontrollerade mot [MusicBrainz](https://musicbrainz.org/).

`vendor/jsQR.js` är [jsQR](https://github.com/cozmo/jsQR) (Apache 2.0). Projektet har ingen koppling till Hitster eller YouTube.
