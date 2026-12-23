import { describe, expect, it } from 'vitest';
import { guessMapping, readCtc, readDay, readImportFile, readRow } from './recruit-import';

const csv = (s: string) => Buffer.from(s, 'utf8');

describe('recruitment import reader', () => {
  it('finds the heading row and the columns, below a title row', async () => {
    const f = await readImportFile(csv('Resumes December,,,\nCandidate Name,Contact,Position,Source\nAsha Example,98765 43210,Tester,Naukri\n'));
    expect(f.rows).toHaveLength(1);
    expect(guessMapping(f.headers, f.rows)).toEqual({ name: 0, phone: 1, position: 2, source: 3 });
    expect(readRow(f.rows[0]!, guessMapping(f.headers, f.rows), '2026-12-23')).toMatchObject({ row: 3, name: 'Asha Example', phone: '+919876543210', position: 'Tester', source: 'Naukri', receivedOn: '2026-12-23', problem: null });
  });
  it('takes the column that really holds mobile numbers', async () => {
    const f = await readImportFile(csv('Name,Contact,Digits\nA One,asha,9876543210\nB Two,b,9876543211\n'));
    expect(guessMapping(f.headers, f.rows)).toMatchObject({ name: 0, phone: 2 });
  });
  it('says why a row cannot be used', () => {
    const map = { name: 0, phone: 1, receivedOn: 2 };
    const p = (...cells: string[]) => readRow({ row: 2, cells }, map, '2026-12-23').problem;
    expect(p('', '9876543210')).toBe('No name');
    expect(p('A', '')).toBe('No mobile number');
    expect(p('A', '12345')).toBe('The mobile number is not valid');
    expect(p('A', '9876543210', 'soon')).toMatch(/not readable/);
    expect(p('A', '9876543210', '24/12/2026')).toBe('The date is in the future');
    expect(p('A', '9876543210', '22/12/2026')).toBeNull();
  });
  it('refuses files it cannot read', async () => {
    await expect(readImportFile(Buffer.from([0x25, 0, 1, 2]))).rejects.toThrow(/could not be opened/);
    await expect(readImportFile(csv('hello\nworld\n'))).rejects.toThrow(/No heading row/);
  });
  it('reads dates day first, and amounts', () => {
    expect([readDay('3/4/2026'), readDay('03-04-26'), readDay('2026-04-03'), readDay('3 Apr 2026'), readDay('31/02/2026')]).toEqual(['2026-04-03', '2026-04-03', '2026-04-03', '2026-04-03', null]);
    expect([readCtc('4.5 LPA'), readCtc('4,50,000'), readCtc('4.5'), readCtc('negotiable')]).toEqual(['450000.00', '450000.00', '450000.00', null]);
  });
});
