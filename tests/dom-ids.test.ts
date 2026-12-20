/**
 * Static DOM contract check: every element id looked up by the game and UI
 * must exist in index.html. This catches the classic "null element" crash at
 * menu/dialogue/pause time without needing a browser.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');

const readSources = (dir: string): string[] => {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...readSources(full));
    else if (entry.endsWith('.ts')) out.push(readFileSync(full, 'utf8'));
  }
  return out;
};

const html = readFileSync(join(root, 'index.html'), 'utf8');
const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

const sources = [readFileSync(join(root, 'src/main.ts'), 'utf8'), ...readSources(join(root, 'src'))].join('\n');

// Ids created dynamically by UI template strings count as present too.
for (const match of sources.matchAll(/\bid="([\w-]+)"/g)) htmlIds.add(match[1]);

const lookedUp = new Set<string>();
for (const match of sources.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)) lookedUp.add(match[1]);
for (const match of sources.matchAll(/querySelector(?:All)?(?:<[^>]*>)?\(\s*['"]#([\w-]+)['"]\s*\)/g)) lookedUp.add(match[1]);

describe('index.html contract', () => {
  it('contains every id the runtime looks up', () => {
    const missing = [...lookedUp].filter((id) => !htmlIds.has(id)).sort();
    expect(missing).toEqual([]);
  });

  it('contains the core shell ids', () => {
    for (const id of [
      'game-canvas',
      'loading',
      'loading-fill',
      'loading-status',
      'error-overlay',
      'error-message',
      'error-reload',
      'screen-menu',
      'screen-pause',
      'screen-settings',
      'hud',
      'choice-modal',
      'dialogue',
      'map-overlay',
      'toast',
    ]) {
      expect(htmlIds.has(id)).toBe(true);
    }
  });

  it('every data-action button is declared on a button element', () => {
    const actions = [...html.matchAll(/<button[^>]*data-action="([^"]+)"/g)].map((m) => m[1]);
    expect(actions.length).toBeGreaterThan(5);
    expect(new Set(actions).size).toBe(actions.length);
  });
});
