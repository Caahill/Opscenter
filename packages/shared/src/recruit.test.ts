import { describe, expect, it } from 'vitest';
import { advanceStage, readMobile, stageAfterCall, stageAfterInterview } from './recruit';

describe('readMobile', () => {
  it.each([
    ['98765 43210', '+919876543210'],
    ['098765-43210', '+919876543210'],
    ['919876543210', '+919876543210'],
    ['+91 98765 43210', '+919876543210'],
    ['+91 098765 43210', '+919876543210'],
    ['0091 9876543210', '+919876543210'],
    ['9876543210.0', '+919876543210'],
    ['12345 / 98765 43210', '+919876543210'],
    ['+971 50 123 4567', '+971501234567'],
  ])('%s', (raw, out) => expect(readMobile(raw)).toBe(out));
  it.each(['', '12345', '1234567890', 'not given', '+91 12345 67890'])('rejects "%s"', (raw) => expect(readMobile(raw)).toBeNull());
});

describe('automatic stages', () => {
  it('only move forward, and never out of a closed stage or a hold', () => {
    expect(advanceStage('RESUME_RECEIVED', 'CONTACTED')).toBe('CONTACTED');
    expect(advanceStage('TECH_SCHEDULED', 'CONTACTED')).toBe('TECH_SCHEDULED');
    for (const s of ['REJECTED', 'WITHDRAWN', 'JOINED', 'ON_HOLD'] as const) expect(advanceStage(s, 'OFFER_RELEASED')).toBe(s);
  });
  it('follow the call outcome', () => {
    expect(stageAfterCall('RESUME_RECEIVED', 'NO_ANSWER')).toBe('PENDING_CALL');
    expect(stageAfterCall('PENDING_CALL', 'INTERESTED')).toBe('CONTACTED');
    expect(stageAfterCall('CONTACTED', 'BUSY')).toBe('CONTACTED');
    expect(stageAfterCall('CONTACTED', 'NOT_INTERESTED')).toBe('WITHDRAWN');
    expect(stageAfterCall('PENDING_CALL', 'NUMBER_INVALID')).toBe('NEEDS_REVIEW');
  });
  it('follow the interview', () => {
    const i = (round: 'HR' | 'TECHNICAL' | 'FINAL', status: 'SCHEDULED' | 'COMPLETED' | 'NO_SHOW', result: 'SHORTLISTED' | 'REJECTED' | null = null) => ({ round, status, result });
    expect(stageAfterInterview('CONTACTED', i('HR', 'SCHEDULED'))).toBe('HR_SCHEDULED');
    expect(stageAfterInterview('HR_SCHEDULED', i('HR', 'COMPLETED'))).toBe('HR_COMPLETED');
    expect(stageAfterInterview('HR_COMPLETED', i('HR', 'COMPLETED', 'SHORTLISTED'))).toBe('HR_SHORTLISTED');
    expect(stageAfterInterview('TECH_SCHEDULED', i('TECHNICAL', 'COMPLETED', 'REJECTED'))).toBe('TECH_REJECTED');
    expect(stageAfterInterview('TECH_SHORTLISTED', i('FINAL', 'COMPLETED', 'SHORTLISTED'))).toBe('SELECTED');
    expect(stageAfterInterview('HR_SCHEDULED', i('HR', 'NO_SHOW'))).toBe('HR_SCHEDULED');
  });
});
