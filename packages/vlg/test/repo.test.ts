/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il repo contiene davvero tutto il codice?
 *
 * Sembra una domanda oziosa e non lo è. `.gitignore` conteneva `data/` — senza
 * slash iniziale — e git applica una regola così a **ogni** livello: ignorava
 * anche `src/server/data/`. Un file nuovo lì dentro spariva senza un avviso:
 * `git add -A` lo saltava in silenzio, il build locale funzionava perché il
 * file era sul disco, le prove passavano, e ci si accorgeva di tutto solo in
 * pubblicazione, con un `Cannot find module` in faccia.
 *
 * È il tipo di guasto peggiore che ci sia: **tutto verde in locale, rotto solo
 * dove non puoi guardare**. Questa prova guarda il repo con gli occhi di chi lo
 * clona, che è poi quello che fa Replit.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const RADICE = fileURLToPath(new URL('..', import.meta.url))

/** Tutti i sorgenti sul disco, esclusi i posti che non sono codice. */
function sorgentiSuDisco(dentro: string): string[] {
  const trovati: string[] = []
  const salta = new Set(['node_modules', 'dist', '.git', 'data'])

  const scendi = (cartella: string) => {
    for (const voce of readdirSync(cartella, { withFileTypes: true })) {
      if (voce.name.startsWith('.') || salta.has(voce.name)) continue
      const percorso = join(cartella, voce.name)
      if (voce.isDirectory()) scendi(percorso)
      else if (/\.(ts|tsx|css|json)$/.test(voce.name)) trovati.push(percorso)
    }
  }
  scendi(join(RADICE, dentro))
  return trovati.map((p) => relative(RADICE, p).split(sep).join('/'))
}

function tracciati(): Set<string> {
  // Nel monorepo il gioco vive in un package non ancora committato (worktree di
  // lavoro): oltre ai file tracciati contiamo anche quelli presenti ma NON
  // ignorati (--others --exclude-standard). Cosi' la prova passa prima del
  // commit e continua a bocciare un sorgente che una regola .gitignore nasconde.
  const uscita = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard'],
    { cwd: RADICE, encoding: 'utf8' },
  )
  return new Set(uscita.split('\n').filter(Boolean))
}

test('ogni sorgente sta nel repo: chi clona compila', () => {
  const dentro = tracciati()
  const mancanti: string[] = []
  for (const cartella of ['src', 'test']) {
    for (const f of sorgentiSuDisco(cartella)) {
      if (!dentro.has(f)) mancanti.push(f)
    }
  }

  assert.deepEqual(
    mancanti,
    [],
    `questi file esistono sul disco ma NON sono nel repo, quindi chi clona non li ha:\n` +
      mancanti.map((f) => `  ${f}`).join('\n') +
      `\nquasi sempre è una regola di .gitignore senza slash iniziale.`,
  )
})

test('le regole di .gitignore che valgono per la radice sono ancorate alla radice', () => {
  const pericolose = ['data/', 'dist/', 'build/', 'public/', 'src/']
  // Il .gitignore che conta e' quello alla radice del repo (monorepo): una
  // regola non ancorata li' verrebbe applicata anche dentro packages/vlg/.
  const radiceRepo = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: RADICE,
    encoding: 'utf8',
  }).trim()
  const righe = readFileSync(join(radiceRepo, '.gitignore'), 'utf8')
    .split('\n')
    .map((r) => r.trim())
    .filter((r) => r && !r.startsWith('#'))

  for (const riga of righe) {
    assert.equal(
      pericolose.includes(riga),
      false,
      `"${riga}" in .gitignore non è ancorata: git la applica a ogni livello, ` +
        `quindi ignorerebbe anche src/**/${riga}. Scrivila come "/${riga}".`,
    )
  }
})
