import { describe, expect, it } from 'vitest';
import { emailParts, emailPreview, splitQuotedText } from './email-quote';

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

describe('emailParts', () => {
  it('shortens wrapped "<link>" tracking links and image placeholders', () => {
    const parts = emailParts('Follow us\n[image:\nInstagram]\n<https://clicks.example.com/f/a/40EL~~/AAA-\nH3pf~~>\nPrivacy policy <https://www.example.com/privacy>');
    expect(parts).toEqual([
      { kind: 'text', text: 'Follow us\n' },
      { kind: 'link', href: 'https://clicks.example.com/f/a/40EL~~/AAA-H3pf~~', label: 'Instagram' },
      { kind: 'text', text: '\n' },
      { kind: 'link', href: 'https://www.example.com/privacy', label: 'Privacy policy' },
    ]);
  });

  it('uses the words or image just before a link as its text, but not a sentence', () => {
    expect(emailParts('[image: Instagram]<https://example.com/ig>')).toEqual([{ kind: 'link', href: 'https://example.com/ig', label: 'Instagram' }]);
    expect(emailParts('Hi,\nManage it here:\n<https://example.com/m>')).toEqual([
      { kind: 'text', text: 'Hi,\nManage it here:\n' },
      { kind: 'link', href: 'https://example.com/m', label: 'example.com' },
    ]);
    expect(emailParts('Your hosting plan renews on 1 January, so please check it\n<https://example.com/m>')[1]).toEqual({ kind: 'link', href: 'https://example.com/m', label: 'example.com' });
  });

  it('links bare addresses without the full stop after them, and leaves other text alone', () => {
    expect(emailParts('See https://example.com/a. Thanks')).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'link', href: 'https://example.com/a', label: 'example.com' },
      { kind: 'text', text: '. Thanks' },
    ]);
    expect(emailParts('javascript:alert(1) and [email hidden]')).toEqual([{ kind: 'text', text: 'javascript:alert(1) and [email hidden]' }]);
  });
});

describe('emailPreview', () => {
  it('gives one clean line, even when the snippet stops inside a link', () => {
    expect(emailPreview('Manage it here: <https://clicks.example.com/f/a/s5-30sQRK-YHCYSM-\ngzpfQ~~/AAAHahA~/IRY7cZtB73NmDrXzLCMLPuJVv3SkPXIjuixyno4ydI')).toBe('Manage it here: clicks.example.com');
    expect(emailPreview('Hi,\n[image: Logo]\nPrivacy policy\n<https://example.com/p>')).toBe('Hi, Logo Privacy policy');
  });
});
