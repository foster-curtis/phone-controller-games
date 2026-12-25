// Round-trip tests for the bank serializer and Save handler (PLATFORM decision #14).
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { SoundBankFile } from '@pcg/audio-kit';
import { bank } from '../../../sunny-side/src/audio/sounds';
import { handleSave } from './saveHandler';
import { parseBankText, serializeBank } from './serialize';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const file = join(root, 'apps/sunny-side/src/audio/sounds.ts');
const text = readFileSync(file, 'utf8');
const clone = (): {
  sounds: Record<string, unknown>;
  tuning: Record<string, unknown>;
  notes?: object;
} => structuredClone(bank) as never;
const ser = (b: unknown) => serializeBank(text, b as SoundBankFile, { filepath: file });

describe('serializeBank on the real Sunny Side bank', () => {
  it('(a) an unchanged bank is byte-identical', async () => {
    expect(await ser(bank)).toBe(text);
    expect(parseBankText(text)).toEqual(bank);
  });

  it('(b) changing one parameter changes exactly one line', async () => {
    const b = clone();
    const arr = [...(b.sounds.egg_bump as number[])];
    arr[2] = 200;
    b.sounds.egg_bump = arr;
    const out = (await ser(b)).split('\n');
    const was = text.split('\n');
    expect(out).toHaveLength(was.length);
    const diff = out.filter((l, i) => l !== was[i]);
    expect(diff).toHaveLength(1);
    expect(diff[0]).toContain('egg_bump: [1.6, 0.1, 200,');
  });

  it('keeps trailing comments of sounds lines', async () => {
    const b = clone();
    b.sounds.count_beep = [1, 0, 800, 0, 0.06, 0.08, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8];
    const out = await ser(b);
    expect(out).toContain('count_beep: [1, 0, 800, 0, 0.06,');
    expect(out).toContain('0.8], // soft G5, in key');
    expect(out).toContain('{ sequence: [ // "3" at 0');
    expect(out).toContain("{ at: 2950, sound: 'burner_ignite' }, // fw_boom lands");
  });

  it('(c) adding a sound appends it and only adds lines', async () => {
    const b = clone();
    b.sounds.zap = [1, 0.05, 440, 0, 0.1, 0.1];
    b.sounds.zap_pair = {
      layers: [
        { at: 0, sound: 'zap' },
        { at: 20, sound: 'zap' },
      ],
    };
    b.tuning.zap_pair = { volume: 0.5, max: 2, windowMs: 100 };
    b.notes = { zap: "it's a zap" };
    const out = await ser(b);
    const was = text.split('\n');
    const lines = out.split('\n');
    // every old line survives, in order
    let i = 0;
    for (const l of lines) if (l === was[i]) i++;
    expect(i).toBe(was.length);
    expect(lines.length - was.length).toBe(6);
    expect(out).toContain(
      "zap_pair: { layers: [{ at: 0, sound: 'zap' }, { at: 20, sound: 'zap' }] },",
    );
    expect(parseBankText(out)).toEqual(b);
  });

  it('rejects ids and numbers it cannot write', async () => {
    const b = clone();
    b.sounds['Bad Id'] = [1];
    await expect(ser(b)).rejects.toThrow(/must match/);
    const c = clone();
    c.sounds.egg_bump = [Number.NaN];
    await expect(ser(c)).rejects.toThrow(/finite/);
  });
});

describe('handleSave', () => {
  const fake = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'lab-'));
    mkdirSync(join(dir, 'apps/game/src/audio'), { recursive: true });
    writeFileSync(join(dir, 'apps/game/package.json'), '{}');
    writeFileSync(join(dir, '.prettierrc'), readFileSync(join(root, '.prettierrc')));
    writeFileSync(join(dir, 'apps/game/src/audio/sounds.ts'), text);
    return dir;
  };
  const body = (game: unknown) => JSON.stringify({ game, bank });

  it('(d) rejects paths outside apps/*/src/audio/sounds.ts and bad requests', async () => {
    const dir = fake();
    for (const g of [
      '../x',
      'sunny-side/../../',
      '..',
      '',
      'nope',
      'game/../game',
      'Game',
      42,
      null,
    ]) {
      const r = await handleSave(dir, 'POST', body(g));
      expect(r.ok, String(g)).toBe(false);
    }
    expect((await handleSave(dir, 'GET', body('game'))).ok).toBe(false);
    expect((await handleSave(dir, 'POST', '{nope')).ok).toBe(false);
    expect((await handleSave(dir, 'POST', JSON.stringify({ game: 'game', bank: 3 }))).ok).toBe(
      false,
    );
  });

  it('writes only when the content changed', async () => {
    const dir = fake();
    expect(await handleSave(dir, 'POST', body('game'))).toEqual({
      ok: true,
      path: 'apps/game/src/audio/sounds.ts',
      changed: false,
    });
    const b = clone();
    b.tuning.ready = { volume: 0.5, max: 3, windowMs: 200, priority: 2 };
    const r = await handleSave(dir, 'POST', JSON.stringify({ game: 'game', bank: b }));
    expect(r).toMatchObject({ ok: true, changed: true });
    expect(readFileSync(join(dir, 'apps/game/src/audio/sounds.ts'), 'utf8')).toContain(
      'ready: { volume: 0.5',
    );
  });
});
