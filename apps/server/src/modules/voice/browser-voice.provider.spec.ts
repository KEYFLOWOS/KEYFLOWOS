import { describe, it, expect } from 'vitest';
import { BrowserVoiceProvider } from './browser-voice.provider';

describe('BrowserVoiceProvider', () => {
  it('exposes default browser TTS metadata and fails closed on server-side synthesize()', async () => {
    const provider = new BrowserVoiceProvider();
    expect(provider.name).toBe('browser');
    expect(provider.defaultVoice).toBe('default');
    expect(provider.voices.length).toBeGreaterThan(0);
    await expect(provider.synthesize('biz_1')).rejects.toThrow(/does not generate server audio/i);
  });
});
