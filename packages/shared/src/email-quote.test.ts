import { describe, expect, it } from 'vitest';
import { splitQuotedText } from './email-quote';

describe('splitQuotedText', () => {
  it('folds an Apple Mail reply quoted with ">"', () => {
    const body = 'Hi Team,\n\nThanks for doing these.\n\nIan.\n\n\uFFFC\n\n> On 21 Dec 2026, at 8:19 pm, Team Demo <support@example.com> wrote:\n> \n> Dear Client,\n> Regards.';
    const r = splitQuotedText(body);
    expect(r.main).toBe('Hi Team,\n\nThanks for doing these.\n\nIan.');
    expect(r.quoted).toMatch(/^> On 21 Dec 2026/);
  });

  it('folds a Gmail reply with "On ... wrote:" split over two lines', () => {
    const r = splitQuotedText('Sounds good.\n\nOn Mon, 22 Dec 2026 at 10:14, Demo Co <\n[email hidden]> wrote:\n> Earlier text');
    expect(r.main).toBe('Sounds good.');
    expect(r.quoted).toContain('Earlier text');
  });

  it('folds an Outlook reply', () => {
    const r = splitQuotedText('Approved.\r\n\r\nFrom: Example Pty Ltd\r\nSent: Monday, 22 December 2026 10:00\r\nTo: Support\r\nSubject: Proposal');
    expect(r.main).toBe('Approved.');
    expect(r.quoted).toMatch(/^From: Example/);
  });

  it('leaves a message with no quote alone, and never folds the whole body', () => {
    expect(splitQuotedText('Just one line.')).toEqual({ main: 'Just one line.', quoted: null });
    expect(splitQuotedText('> only a quote\n> here').quoted).toBeNull();
    expect(splitQuotedText('See below:\n> one quoted line\nand my answer after it\nmore of my answer\nand more').quoted).toBeNull();
  });
});
