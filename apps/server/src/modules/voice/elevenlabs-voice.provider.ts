import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { VoiceProvider, VoiceInfo } from './voice-provider.interface';
import { keyDisabled } from '../../core/config/env';
import { keyDisabledRefusal } from '../ai/model-gateway.service';
import {
  authorizeModelInvocation,
  bindTrustedOperation,
  computeInputDigest,
  recordModelProviderAttempt,
  recordModelProviderSuccess,
  verifyAuthorizationGrant,
} from '../../core/ai/model-authorization-policy';

const VOICES: VoiceInfo[] = [
  { key: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', language: 'en' },
  { key: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi', language: 'en' },
  { key: 'EXAVITQu4vr4xnSDxMaL', name: 'Bella', language: 'en' },
  { key: 'ErXwobaYiN019PkySvjV', name: 'Antoni', language: 'en' },
  { key: 'MF3mGyEYCl7XYWbV9V6O', name: 'Elli', language: 'en' },
  { key: 'TxGEqnHWrfWFTfGW9XjX', name: 'Josh', language: 'en' },
  { key: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', language: 'en' },
  { key: 'yoZ06aMxZJJ28mfd3POQ', name: 'Sam', language: 'en' },
];

@Injectable()
export class ElevenLabsVoiceProvider implements VoiceProvider {
  readonly name = 'elevenlabs';
  readonly displayName = 'ElevenLabs';
  readonly defaultVoice = '21m00Tcm4TlvDq8ikWAM';
  readonly voices = VOICES;

  async synthesize(businessId: string, text: string, voice?: string): Promise<Buffer> {
    // V1-24b (SEC-V124-1): the gateway's KEY-disabled 503, before the key is read or a request is made.
    if (keyDisabled()) throw keyDisabledRefusal();

    // U05-R1 Steps 9-10: Govern ElevenLabs TTS under unified speech_tts modality policy.
    const inputPayload = { text, voice: voice ?? this.defaultVoice };
    const grant = authorizeModelInvocation({
      operationId: 'elevenlabs_voice_tts',
      trustedBinding: bindTrustedOperation('elevenlabs_voice_tts'),
      entryPoint: 'voice.elevenlabs',
      expectedModality: 'speech_tts',
      businessId,
      actorAuthority: 'tenant_member',
      inputPayload,
    });
    const inputDigest = computeInputDigest(inputPayload);

    const apiKey = process.env.ELEVENLABS_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableException('ELEVENLABS_API_KEY is not configured.');
    }
    const voiceId = voice || process.env.ELEVENLABS_VOICE_ID || this.defaultVoice;
    const safe = text.trim();
    if (!safe) {
      throw new ServiceUnavailableException('No text supplied for synthesis.');
    }

    verifyAuthorizationGrant(grant, {
      operationId: 'elevenlabs_voice_tts',
      businessId: grant.businessId,
      inputDigest,
      modality: 'speech_tts',
    });
    recordModelProviderAttempt(grant, 'elevenlabs');

    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': apiKey,
        },
        body: JSON.stringify({
          text: safe.length > 5000 ? safe.slice(0, 5000) : safe,
          model_id: 'eleven_monolingual_v1',
        }),
        signal: AbortSignal.timeout(20_000),
      },
    );

    if (!res.ok) {
      const body = await res.text().catch(() => 'unknown');
      throw new ServiceUnavailableException(`ElevenLabs TTS failed: ${res.status} ${body}`);
    }

    recordModelProviderSuccess(grant, 'elevenlabs');
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }
}
