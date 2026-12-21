import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env';
import { requireConnected } from './providers';

const env = (over: Partial<Env>) => ({ NODE_ENV: 'production', GMAIL_MODE: 'fake', WHATSAPP_MODE: 'fake', ...over }) as Env;

describe('requireConnected', () => {
  it('refuses a fake channel on a deployed site', () => {
    expect(() => requireConnected(env({}), 'EMAIL')).toThrow('Gmail is not connected yet');
    expect(() => requireConnected(env({}), 'WHATSAPP')).toThrow('WhatsApp is not connected yet');
  });
  it('allows a live channel', () => {
    expect(() => requireConnected(env({ GMAIL_MODE: 'live' }), 'EMAIL')).not.toThrow();
    expect(() => requireConnected(env({ WHATSAPP_MODE: 'live' }), 'WHATSAPP')).not.toThrow();
  });
  it('refuses WhatsApp off everywhere, even locally', () => {
    expect(() => requireConnected(env({ WHATSAPP_MODE: 'off' }), 'WHATSAPP')).toThrow('WhatsApp is not connected yet');
    expect(() => requireConnected(env({ NODE_ENV: 'development', WHATSAPP_MODE: 'off' }), 'WHATSAPP')).toThrow('WhatsApp is not connected yet');
  });
  it('keeps the fakes for local development and tests', () => {
    expect(() => requireConnected(env({ NODE_ENV: 'development' }), 'EMAIL')).not.toThrow();
    expect(() => requireConnected(env({ NODE_ENV: 'test' }), 'WHATSAPP')).not.toThrow();
  });
});
