# Proti proudu

3D střílečka v prohlížeči na motivy klasických her o letu nad řekou. Letoun pije z řeky: nízko nad hladinou nabírá energii, nad 62 metry ho vidí radar.

## Pravidla

- **Energie** ubývá letem, střelbou a hlavně přídavným spalováním. Doplníš ji letem těsně nad vodou (do 7 m).
- **Prázdná nádrž** neznamená konec: motor zhasne, zbraně mlčí a letoun klesá k hladině, kde se může napít.
- **Kanón** střílí jen tam, kam míří příď. **Rakety** se navádějí samy na cíl v oranžovém rámečku.
- **Radar** tě nad 62 m zaměří a pošle řízenou střelu. Ztratí tě, když klesneš pod 17 m, nebo ji můžeš sestřelit.
- **Proud** je násobič skóre až ×8. Roste za zásahy, průlety oblouky, těsné průlety kolem skal a let u hladiny. Zásah ho srazí na polovinu.
- **Přehrada** uzavírá každou krajinu. Znič modré jádro, které je pokaždé jinde, a prolétni průrvou, nebo hráz přeleť v dosahu radaru.
- **Čluny s nádržemi** po zničení uvolní rakety, nebo opravu trupu.

Dvacet úrovní od Delty za úsvitu po Pramen v ohni: osm druhů terénu, každá úroveň má vlastní světlo, počasí, šířku a zákruty řeky i skladbu nepřátel. Obtížnost roste postupně, po dvacáté úrovni začíná řeka znovu a rychleji. Úrovně popisuje tabulka `BIOMES` v `src/biomes.js`. V krajině, do které jsi už doletěl, můžeš příště začít.

## Ovládání

| Akce | Klávesnice a myš | Gamepad | Dotyk |
| --- | --- | --- | --- |
| Řízení a výška | pohyb myší, šipky, WASD | levá páčka, směrový kříž | tažení prstem |
| Kanón | levé tlačítko, mezerník | A, RT | střílí sám |
| Raketa | pravé tlačítko, X | X, RB | Raketa |
| Přídavné spalování | Shift | B, LT | Plyn |
| Pauza / zvuk | P / M | Start | tlačítko vpravo nahoře |

Myš řídí svým pohybem, ne polohou kurzoru: když se zastaví, letoun se srovná. Připojený gamepad nebo joystick myš za letu vypne (prohlížeč ho ohlásí až po stisku tlačítka). U joysticku je kanón na spoušti, raketa na druhém přídavné spalování na třetím a pauza na šestém (u větších na desátém) tlačítku. Přitažením páčky letoun stoupá, volba Obrátit výšku to otočí. Citlivost ovladače i myši se nastavuje v nabídce a v pauze.

## Spuštění

Hra je statická stránka bez sestavování. Místně: `node tools/serve.mjs` a otevřít http://localhost:5178.

Krajina, modely, textury, zvuky i hudba vznikají v kódu. Použito: [Three.js](https://threejs.org) (MIT) a písmo Saira (OFL).
