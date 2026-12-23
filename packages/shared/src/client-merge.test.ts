import { describe, expect, it } from 'vitest';
import { duplicateGroups, MergeClientsInput } from './client-merge';

const c = (id: string, companyName: string, website: string | null = null) => ({ id, companyName, website });
const ids = (groups: Array<Array<{ id: string }>>) => groups.map((g) => g.map((x) => x.id).sort());

describe('duplicate clients', () => {
  it('pairs a website with the company name it stands for', () => {
    expect(ids(duplicateGroups([c('a', 'demo-shop.com.au', 'demo-shop.com.au'), c('b', 'Demo Shop Pty Ltd'), c('x', 'Example Traders')]))).toEqual([['a', 'b']]);
  });
  it('joins a third record that links two others', () => {
    expect(ids(duplicateGroups([c('a', 'Demo Shop'), c('b', 'Other Example'), c('d', 'Demo Shop Ltd', 'www.otherexample.com')]))).toEqual([['a', 'b', 'd']]);
  });
  it('does not pair on short names, company words or an ending like .com', () => {
    expect(duplicateGroups([c('a', 'abc.com'), c('b', 'ABC Ltd'), c('d', 'Private Limited'), c('e', 'Pvt Ltd'), c('f', 'one-example.co.uk'), c('g', 'two-example.co.uk')])).toEqual([]);
  });
  it('refuses to merge a client into itself', () => {
    expect(MergeClientsInput.safeParse({ keepId: 'a', removeId: 'a' }).success).toBe(false);
  });
});
