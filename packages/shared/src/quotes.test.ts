import { describe, expect, it } from 'vitest';
import { quoteGaps, scopeFromTemplate, scopeTexts } from './quotes';

const t = {
  plans: ['Social', 'Social Pro'],
  rows: [
    { label: 'Posts', values: ['8', '12'] },
    { label: 'Content strategy', values: ['No', 'Yes'] },
  ],
  sections: [{ title: 'Reports', items: ['Baseline: [same day, or 24 hours]'] }],
  clientNeeds: ['Logo'],
  terms: ['[number]% advance, [number]% later'],
};

describe('scopeFromTemplate', () => {
  it('takes the column of the plan, leaves out No, and prints Yes as the label alone', () => {
    expect(scopeFromTemplate(t, 'Social').included).toEqual([{ label: 'Posts', value: '8' }]);
    expect(scopeFromTemplate(t, 'Social Pro')).toMatchObject({
      plan: 'Social Pro',
      included: [
        { label: 'Posts', value: '12' },
        { label: 'Content strategy', value: '' },
      ],
    });
  });
  it('has no plan when the template has none', () => {
    expect(scopeFromTemplate({ ...t, plans: [], rows: [{ label: 'Pages', values: ['5'] }] }, null)).toMatchObject({ plan: null, included: [{ label: 'Pages', value: '5' }] });
  });
});

it('quoteGaps lists each bracket gap once', () => {
  expect(quoteGaps(scopeTexts(scopeFromTemplate(t, 'Social')))).toEqual(['[same day, or 24 hours]', '[number]']);
});
