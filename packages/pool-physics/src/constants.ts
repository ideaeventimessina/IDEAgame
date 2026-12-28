/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Costanti fisiche portate 1:1 da `scripts/fisica.gd` (Godot 4.5).
 * Stessi nomi e stessi valori dell'originale: queste sono l'oracolo di parità.
 * Unità "tavolo" (non pixel, non metri) tranne dove indicato.
 */

export const TABLE_W = 1000.0;
export const TABLE_H = 500.0;
export const BALL_R = 13.5;
export const CUSHION = 34.0; // spessore della sponda (bordo interno del panno)
export const POCKET_R = BALL_R * 2.15;

// --- taratura fisica reale ---------------------------------------------
// BALL_R (13.5 unità) = raggio di una pallina regolamentare (28.575 mm).
export const METRI_PER_UNITA = 0.028575 / BALL_R;
export const G_REALE = 9.81; // m/s^2
export const G = G_REALE / METRI_PER_UNITA; // gravità in unità-tavolo/s^2

export const MU_STRISCIAMENTO = 0.2; // attrito pallina-panno mentre slitta
export const MU_ROTOLAMENTO = 0.01; // resistenza al rotolamento puro
export const MU_SPIN = 0.044; // decadimento dello spin verticale (effetto)
export const MU_PALLINA = 0.05; // attrito pallina-pallina (causa il "throw")
export const MU_SPONDA_TANGENTE = 0.2; // attrito pallina-sponda: l'effetto devia il rimbalzo
export const SLIP_EPS = 2.0; // unità/s: sotto, rotolamento puro

export const RESTITUTION_CUSHION = 0.86;
export const RESTITUTION_PALLINA = 0.96;
export const STOP_EPS = 4.0; // unità/s, sotto cui la pallina si ferma
export const RESTITUTION_BIRILLO = 0.75;
export const VELOCITA_ABBATTIMENTO = 55.0; // sotto cui il birillo non cade
export const MAX_SPEED = 2100.0; // velocità della bianca a potenza piena (raddoppiata: lo spacco ora apre davvero il rack; sicura col passo a 4 substep → niente tunneling)

// piccola perdita nella componente parallela alla sponda (rimbalzo non speculare)
export const ATTRITO_TANGENTE_SPONDA = 0.985;

export const SUBSTEPS = 4;
