<!-- Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M -->

# ART.md — Biliardo flagship (rotta /biliardo-tavolo)

Contratto visivo. Tutto ciò che si costruisce deve poter essere giustificato da una riga qui.

## Ancora (riferimento scelto da Andrea)
**Pure Pool Pro** (Ripstone/Rockwater) — biliardo FOTOREALISTICO. Cosa guardiamo in quel riferimento:
- feltro con grana e peluria vere (non tinta piatta), luce che lo accarezza;
- bilie lucide con riflessi nitidi dell'ambiente e **ombre di contatto** nette sotto ognuna;
- legno delle sponde caldo e verniciato, con riflesso speculare;
- **ambiente di sala caldo VISIBILE sullo sfondo** (sedie, legno, luci soffuse) — NON un vuoto nero;
- tono generale caldo, cinematografico, ma il tavolo resta perfettamente leggibile dall'alto.

## Cosa deve provare chi apre /biliardo-tavolo nei primi 2 secondi
**"È un tavolo vero."** (una parola: *vero*.)

## Palette / materiali
- Feltro: verde del tema (Circolo di Nino) ma PBR — `MeshPhysicalMaterial` con map + **normal map** (trama panno) + sheen; non deve sembrare plastica.
- Legno cornice: noce caldo, `clearcoat` (vernice), normal/rough map leggere.
- Bilie: `MeshPhysicalMaterial` clearcoat, roughness bassa, numeri nitidi, riflessi dall'HDRI.
- Trim oro: metallo vero (metalness alta) che **brilla** (bloom).
- Stecca: acero/ebano con ghiera e cuoio, riflesso speculare.

## Luce
- **HDRI di sala/pub caldo** come `scene.environment` (riflessi veri sulle bilie + ambient) — sostituisce RoomEnvironment.
- Lampada/soffitto caldo come key dall'alto, con **ombre morbide** e **ombre di contatto** (SSAO/GTAO) sotto le bilie.
- NIENTE vuoto nero: lo sfondo è la sala (anche solo l'HDRI sfocato), calda e soffusa.

## Postprocessing (EffectComposer)
- Tone mapping ACES (già attivo) + esposizione tarata.
- **Bloom** tenue, soglia alta: accende oro, cuoio della lampada, highlight delle bilie — non slava tutto.
- **SSAO/GTAO**: contatto bilie↔panno, angoli delle buche, sotto la cornice.
- (Moviola) **DOF** leggero quando la camera insegue la pallina.

## Regole ferree
- Una schermata, no scroll, TV 16:9 + telefono.
- Three self-hostato (niente CDN). Asset (HDRI, texture) serviti in locale.
- Il giudizio visivo è di Andrea: ogni giro = screenshot guardato, non "sembra buono".

## Stato
- Fatto: scena base (tavolo, 16 bilie PBR, stecca), fisica+regole reali, moviola 360°.
- Tentativo bocciato: "sala buia + pozza di luce" (commit a20425d) — da sostituire con l'ambiente caldo visibile della referenza.
- Da fare: HDRI sala, normal feltro+legno, bloom, SSAO/contact shadows, taratura bilie, stecca migliore, eventuali asset Blender (tavolo/stecca "di punta").
