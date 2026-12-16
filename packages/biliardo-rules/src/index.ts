/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * @workspace/biliardo-rules — motore REGOLE del biliardo 8-ball.
 *
 * Due modalità, entrambe logica PURA sopra @workspace/pool-physics:
 *  - 8-ball CLASSICO  (`rules8ball.ts`): regole ufficiali, call shot sull'8.
 *  - CASINO VELOCE    (`casino.ts`): variante arcade a punti (fish).
 *
 * Il ponte `simulate.ts` produce un `ShotOutcome` da una simulazione fisica.
 */

export * from "./types.ts";
export * from "./rules8ball.ts";
export * from "./casino.ts";
export * from "./simulate.ts";
