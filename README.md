# Proti proudu

3D střílečka v prohlížeči na motivy klasických her o letu nad řekou. Letoun pije z řeky: nízko nad hladinou nabírá energii, nad 62 metry ho vidí radar.

## Pravidla

- **Energie** ubývá letem, střelbou a hlavně přídavným spalováním. Doplníš ji letem těsně nad vodou (do 7 m).
- **Prázdná nádrž** neznamená konec: motor zhasne, zbraně mlčí a letoun klesá k hladině, kde se může napít.
- **Radar** tě nad 62 m zaměří a pošle řízenou střelu. Ztratí tě, když klesneš pod 17 m, nebo ji můžeš sestřelit.
- **Proud** je násobič skóre až ×8. Roste za zásahy, průlety oblouky, těsné průlety kolem skal a let u hladiny. Zásah ho srazí na polovinu.
- **Přehrada** uzavírá každou krajinu. Znič tři modrá jádra a prolétni průrvou, nebo hráz přeleť v dosahu radaru.
- **Čluny s nádržemi** po zničení uvolní rakety, nebo opravu trupu.

Pět krajin: Delta za úsvitu, Rudý kaňon, Mlžné věže, Fjord polární záře a Pramen v ohni. Potom řeka začíná znovu, rychleji.

## Ovládání

| Akce | Klávesnice a myš | Gamepad | Dotyk |
| --- | --- | --- | --- |
| Řízení a výška | myš, šipky, WASD | levá páčka | tažení prstem |
| Kanón | levé tlačítko, mezerník | A, RT | střílí sám |
| Raketa | pravé tlačítko, X | X, RB | Raketa |
| Přídavné spalování | Shift | B, LT | Plyn |
| Pauza / zvuk | P / M | Start | tlačítko vpravo nahoře |

## Spuštění

Hra je statická stránka bez sestavování. Místně: `node tools/serve.mjs` a otevřít http://localhost:5178.

Krajina, modely, textury, zvuky i hudba vznikají v kódu. Použito: [Three.js](https://threejs.org) (MIT) a písmo Saira (OFL).
