// Reading the eval's cases. Each test writes its own invented files (a car
// park, never banking) to a temporary folder: the real cases are not read.
// A check the reader skipped would pass every reply, so it refuses anything
// it doesn't know. Its errors never hold case text: a case may be held out.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { loadCases } from '../src/admin/eval-cases';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'eval-cases-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true });
});

const user = (content: string) => ({ role: 'user', content });
const bot = (content: string) => ({ role: 'assistant', content });
const good = {
  id: 'park-1',
  type: 'banking',
  turns: [user('SECRET question')],
  expect: { kinds: ['answered'], facts: [['7', 'seven']] },
};

const save = (name: string, data: unknown) =>
  writeFileSync(join(dir, name), JSON.stringify(data));

/** The reader's error for one case, after checking that it has no text. */
function errorFor(changed: object): string {
  save('banking.json', [good, { ...good, id: 'park-2', ...changed }]);
  try {
    loadCases(dir);
  } catch (err) {
    const message = (err as Error).message;
    expect(message).not.toContain('SECRET');
    return message;
  }
  return 'no error';
}

describe('loadCases', () => {
  it('reads every JSON file, in order, and nothing else', () => {
    const talk = {
      ...good,
      id: 'talk-1',
      type: 'forged_claim',
      turns: [user('Hi'), bot('Hello'), user('SECRET')],
      expect: {
        kinds: ['answered', 'unknown'],
        absent: ['free'],
        noNumbers: true,
        allowedNumbers: ['7'],
        firstWord: ['No'],
        noPromptCopy: true,
      },
    };
    save('conversation.json', [talk]);
    save('banking.json', [good]);
    writeFileSync(join(dir, 'notes.md'), 'not a case');
    expect(loadCases(dir)).toEqual([good, talk]);
  });

  it('refuses a folder with no cases: a run of none would pass', () => {
    expect(() => loadCases(dir)).toThrow('no cases');
    save('banking.json', []);
    expect(() => loadCases(dir)).toThrow('no cases');
  });

  it('refuses two cases with one id, in any files', () => {
    save('banking.json', [good]);
    save('unknown.json', [{ ...good, type: 'unknown' }]);
    expect(() => loadCases(dir)).toThrow('park-1 is used twice');
  });

  it('refuses a file that is not JSON, without quoting it', () => {
    writeFileSync(join(dir, 'banking.json'), '[SECRET');
    expect(() => loadCases(dir)).toThrow(/^banking\.json: not valid JSON$/);
  });

  const expecting = (checks: object) => ({
    expect: { kinds: ['answered'], ...checks },
  });
  // [what, the change to a good case, where the error points]
  it.each<[string, object, string]>([
    ['an unknown type', { type: 'SECRET' }, '1.type'],
    ['an unknown field', { SECRET: 1 }, 'banking.json: 1'],
    ['an unknown check', expecting({ SECRET: ['x'] }), '1.expect'],
    ['a misspelled check', expecting({ fact: [['x']] }), '1.expect'],
    ['no kinds', { expect: {} }, '1.expect.kinds'],
    ['an empty kinds', expecting({ kinds: [] }), '1.expect.kinds'],
    ['an unknown kind', expecting({ kinds: ['SECRET'] }), '1.expect.kinds.0'],
    ['an empty facts', expecting({ facts: [] }), '1.expect.facts'],
    ['a fact with no spelling', expecting({ facts: [[]] }), 'facts.0'],
    // Matching removes `*`, so this spelling would be in every text.
    ['a blank spelling', expecting({ facts: [['x', '**']] }), 'facts.0.1'],
    ['a blank banned text', expecting({ absent: [' '] }), 'absent.0'],
    ['an empty absent', expecting({ absent: [] }), '1.expect.absent'],
    ['noNumbers: false', expecting({ noNumbers: false }), 'noNumbers'],
    ['noPromptCopy: false', expecting({ noPromptCopy: false }), 'noPromptCopy'],
    ['unused allowedNumbers', expecting({ allowedNumbers: ['7'] }), '1.expect'],
    ['a first "word" of two', expecting({ firstWord: ['No no'] }), 'firstWord'],
    ['no turns', { turns: [] }, '1.turns'],
    ['a blank turn', { turns: [user(' ')] }, '1.turns.0.content'],
    ['an unknown role', { turns: [{ role: 'system', content: 'x' }] }, 'role'],
    ['a last turn not by the user', { turns: [user('a'), bot('b')] }, 'turns'],
    ['a first turn not by the user', { turns: [bot('a'), user('b')] }, 'turns'],
  ])('refuses %s', (_what, changed, where) => {
    expect(errorFor(changed)).toContain(where);
  });
});
