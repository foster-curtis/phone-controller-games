// The bank passes the kit's bank lint, notes every cue, keeps the one-shots on the ducked music bus, and
// has no sound that could reveal a thief (SPEC §6.11, §6.20, §12.8, §12.9).
import { assertBankClean, lintBank } from '@pcg/audio-kit/lint';
import { describe, expect, it } from 'vitest';
import { bank } from '../sounds';

describe("Thieves' Forum sound bank", () => {
  it('is clean under bank lint, with no mix over full scale at its cue volume', () => {
    expect(() => assertBankClean(bank.sounds, { tuning: bank.tuning })).not.toThrow();
    const cues = new Set(Object.keys(bank.tuning));
    const loud = lintBank(bank.sounds, { tuning: bank.tuning }).filter(
      (r) => cues.has(r.id) && r.warnings.length > 0,
    );
    expect(loud).toEqual([]);
  });

  it('every tuned cue exists and has a note', () => {
    for (const id of Object.keys(bank.tuning)) {
      expect(bank.sounds, id).toHaveProperty(id);
      expect(bank.notes, id).toHaveProperty(id);
    }
  });

  it('market one-shots play on the music bus, so one duck covers them; effects do not', () => {
    for (const [id, t] of Object.entries(bank.tuning))
      expect('bus' in t ? t.bus : 'sfx', id).toBe(id.startsWith('amb_') ? 'music' : 'sfx');
  });

  it('no id suggests a grab, a pickpocket or a tip payout', () => {
    for (const id of Object.keys(bank.sounds))
      expect(id).not.toMatch(/grab|steal|theft|pocket|loot|purse|payout|(^|_)tip/i);
  });
});
