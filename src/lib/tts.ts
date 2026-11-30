import { apiFetch } from './api';
import { VoiceTtsResponse } from '../types';

export const GEMINI_VOICE_OPTIONS = [
  { id: 'Kore', label: 'Vaani Kore (Warm & Clear)' },
  { id: 'Zephyr', label: 'Vaani Zephyr (Bright & Friendly)' },
  { id: 'Puck', label: 'Vaani Puck (Conversational)' },
  { id: 'Charon', label: 'Vaani Charon (Calm & Deep)' },
  { id: 'Fenrir', label: 'Vaani Fenrir (Crisp)' },
] as const;

export type GeminiVoiceOption = (typeof GEMINI_VOICE_OPTIONS)[number]['id'];

export interface TtsSettings {
  enabled: boolean;
  voiceURI: string; // 'gemini:<VoiceName>', 'auto', or SpeechSynthesisVoice.voiceURI
  geminiVoice: GeminiVoiceOption;
  rate: number; // 0.8 to 1.25
}

const STORAGE_ENABLED = 'vaanios_tts_v1';
const STORAGE_VOICE = 'vaanios_tts_voice_v1';
const STORAGE_GEMINI_VOICE = 'vaanios_tts_gemini_voice_v1';
const STORAGE_RATE = 'vaanios_tts_rate_v1';

export function loadTtsSettings(): TtsSettings {
  let enabled = true;
  let voiceURI = 'auto';
  let geminiVoice: GeminiVoiceOption = 'Kore';
  let rate = 0.98;
  try {
    const savedEnabled = localStorage.getItem(STORAGE_ENABLED);
    if (savedEnabled !== null) enabled = savedEnabled === 'true';
    const savedVoice = localStorage.getItem(STORAGE_VOICE);
    if (savedVoice) voiceURI = savedVoice;
    const savedGeminiVoice = localStorage.getItem(STORAGE_GEMINI_VOICE);
    if (savedGeminiVoice && GEMINI_VOICE_OPTIONS.some((v) => v.id === savedGeminiVoice)) {
      geminiVoice = savedGeminiVoice as GeminiVoiceOption;
    }
    const savedRate = Number(localStorage.getItem(STORAGE_RATE));
    if (Number.isFinite(savedRate) && savedRate >= 0.7 && savedRate <= 1.4) {
      rate = savedRate;
    }
  } catch {
    // Ignore storage access errors
  }
  return { enabled, voiceURI, geminiVoice, rate };
}

export function saveTtsSettings(next: Partial<TtsSettings>): TtsSettings {
  const merged = { ...loadTtsSettings(), ...next };
  try {
    localStorage.setItem(STORAGE_ENABLED, String(merged.enabled));
    localStorage.setItem(STORAGE_VOICE, merged.voiceURI);
    localStorage.setItem(STORAGE_GEMINI_VOICE, merged.geminiVoice);
    localStorage.setItem(STORAGE_RATE, String(merged.rate));
  } catch {
    // Ignore storage access errors
  }
  return merged;
}

export function isTtsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    (typeof Audio !== 'undefined' || 'speechSynthesis' in window)
  );
}

export function isDeviceSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isDeviceSpeechSupported()) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

export function subscribeTtsVoices(onUpdate: (voices: SpeechSynthesisVoice[]) => void): () => void {
  if (!isDeviceSpeechSupported()) return () => {};
  const emit = () => onUpdate(getAvailableVoices());
  emit();
  const synth = window.speechSynthesis;
  if (typeof synth.addEventListener === 'function') {
    synth.addEventListener('voiceschanged', emit);
    return () => synth.removeEventListener('voiceschanged', emit);
  }
  const prev = synth.onvoiceschanged;
  synth.onvoiceschanged = emit;
  return () => {
    if (synth.onvoiceschanged === emit) synth.onvoiceschanged = prev ?? null;
  };
}

function scoreVoiceForLanguage(voice: SpeechSynthesisVoice, lang: 'en' | 'hi' | 'gu', hasDevanagariOrGujarati: boolean): number {
  const vLang = voice.lang.toLowerCase();
  const vName = voice.name.toLowerCase();

  // Never let a non-Indic / en-US voice attempt Devanagari, Gujarati, or Hinglish/Gujlish
  if ((lang === 'hi' || lang === 'gu' || hasDevanagariOrGujarati) && !vLang.startsWith('hi') && !vLang.startsWith('gu') && vLang !== 'en-in') {
    return -1;
  }

  let score = 0;

  if (lang === 'hi') {
    if (vLang === 'hi-in') score += 100;
    else if (vLang.startsWith('hi')) score += 85;
    else if (!hasDevanagariOrGujarati && vLang === 'en-in') score += 55;
    else return -1;
  } else if (lang === 'gu') {
    if (vLang === 'gu-in') score += 100;
    else if (vLang.startsWith('gu')) score += 85;
    else if (!hasDevanagariOrGujarati && vLang === 'hi-in') score += 60;
    else if (!hasDevanagariOrGujarati && vLang === 'en-in') score += 45;
    else return -1;
  } else {
    // English
    if (vLang === 'en-in') score += 100;
    else if (vLang === 'en-gb') score += 70;
    else if (vLang.startsWith('en')) score += 55;
    else return -1;
  }

  if (vName.includes('natural') || vName.includes('neural')) score += 15;
  if (vName.includes('google')) score += 12;
  if (vName.includes('microsoft')) score += 8;
  if (vName.includes('india')) score += 6;

  return score;
}

export interface VoiceResolutionResult {
  voice: SpeechSynthesisVoice | null;
  targetLocale: string;
  supported: boolean;
  reason?: string;
}

export function selectBestVoice(
  voices: SpeechSynthesisVoice[],
  lang: 'en' | 'hi' | 'gu',
  preferredVoiceURI: string,
  text: string
): VoiceResolutionResult {
  const hasIndicScript = /[\u0900-\u097F\u0A80-\u0AFF]/.test(text);
  const targetLocale = lang === 'hi' ? 'hi-IN' : lang === 'gu' ? 'gu-IN' : 'en-IN';

  if (voices.length === 0) {
    return {
      voice: null,
      targetLocale,
      supported: false,
      reason: 'No speech voices available in this browser.',
    };
  }

  if (preferredVoiceURI && preferredVoiceURI !== 'auto' && !preferredVoiceURI.startsWith('gemini:')) {
    const manual = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (manual) {
      return { voice: manual, targetLocale: manual.lang || targetLocale, supported: true };
    }
  }

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreVoiceForLanguage(v, lang, hasIndicScript);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }

  if (!best) {
    return {
      voice: null,
      targetLocale,
      supported: false,
      reason: `No natural ${targetLocale} voice is installed on this device; showing text reply instead.`,
    };
  }

  return {
    voice: best,
    targetLocale: best.lang || targetLocale,
    supported: true,
  };
}

export interface TtsCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onFallback?: (reason: string) => void;
  onProviderUsed?: (engine: 'gemini' | 'device', detail?: string) => void;
}

export interface TtsProvider {
  readonly id: string;
  readonly label: string;
  isSupported(): boolean;
  getVoices(): SpeechSynthesisVoice[];
  subscribeVoices(onUpdate: (voices: SpeechSynthesisVoice[]) => void): () => void;
  speak(replyText: string, lang: 'en' | 'hi' | 'gu', settings: TtsSettings, callbacks?: TtsCallbacks): boolean;
  stop(): void;
}

export function normalizeTextForSpeech(raw: string, lang: 'en' | 'hi' | 'gu'): string {
  const hasGujarati = /[\u0A80-\u0AFF]/.test(raw);
  const hasDevanagari = /[\u0900-\u097F]/.test(raw);
  const currencyWord =
    lang === 'en'
      ? 'rupees'
      : lang === 'gu'
        ? hasGujarati
          ? 'રૂપિયા'
          : 'rupiya'
        : hasDevanagari
          ? 'रुपये'
          : 'rupaye';
  const toWord = lang === 'en' ? ' to ' : ' se ';

  return raw
    .replace(/\s*\((?:CUST|EMP|BILL)-[A-Z0-9-]+\)/gi, '')
    .replace(/[{}\[\]`*#_~]/g, ' ')
    .replace(/₹\s*(\d+(?:[.,]\d+)?)/g, `$1 ${currencyWord}`)
    .replace(/₹/g, ` ${currencyWord} `)
    .replace(/\s*→\s*/g, toWord)
    .replace(/\/(litre|liter|kg|pack|piece|bottle)/gi, lang === 'en' ? ' per $1' : ' prati $1')
    .replace(/\s+/g, ' ')
    .trim();
}

function base64ToWavBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

export class BrowserSpeechTtsProvider implements TtsProvider {
  readonly id = 'browser-speech-synthesis';
  readonly label = 'Browser / Device Speech Synthesis';

  isSupported(): boolean {
    return isDeviceSpeechSupported();
  }

  getVoices(): SpeechSynthesisVoice[] {
    return getAvailableVoices();
  }

  subscribeVoices(onUpdate: (voices: SpeechSynthesisVoice[]) => void): () => void {
    return subscribeTtsVoices(onUpdate);
  }

  speak(replyText: string, lang: 'en' | 'hi' | 'gu', settings: TtsSettings, callbacks?: TtsCallbacks): boolean {
    if (!settings.enabled || !this.isSupported() || !replyText.trim()) {
      callbacks?.onEnd?.();
      return false;
    }

    const voices = this.getVoices();
    const resolution = selectBestVoice(voices, lang, settings.voiceURI, replyText);
    if (!resolution.supported || !resolution.voice) {
      callbacks?.onFallback?.(resolution.reason || 'Voice playback unavailable for this language on this device.');
      callbacks?.onEnd?.();
      return false;
    }

    const spokenText = normalizeTextForSpeech(replyText, lang);
    if (!spokenText) {
      callbacks?.onEnd?.();
      return false;
    }

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(spokenText);
      utter.voice = resolution.voice;
      utter.lang = resolution.targetLocale;
      utter.rate = Math.min(1.25, Math.max(0.8, settings.rate || 0.98));
      utter.pitch = 1.0;
      utter.onstart = () => callbacks?.onStart?.();
      utter.onend = () => callbacks?.onEnd?.();
      utter.onerror = () => callbacks?.onEnd?.();
      callbacks?.onProviderUsed?.('device', resolution.voice.name);
      callbacks?.onStart?.();
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      callbacks?.onEnd?.();
      return false;
    }
  }

  stop(): void {
    if (!this.isSupported()) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors
    }
  }
}

export class GeminiBackendTtsProvider implements TtsProvider {
  readonly id = 'gemini-backend-tts';
  readonly label = 'Vaani AI Voice Engine (Gemini Free-Tier TTS + Device Fallback)';
  private readonly deviceFallback = new BrowserSpeechTtsProvider();
  private currentAudio: HTMLAudioElement | null = null;
  private currentAudioUrl: string | null = null;
  private requestSeq = 0;

  isSupported(): boolean {
    return isTtsSupported();
  }

  getVoices(): SpeechSynthesisVoice[] {
    return this.deviceFallback.getVoices();
  }

  subscribeVoices(onUpdate: (voices: SpeechSynthesisVoice[]) => void): () => void {
    return this.deviceFallback.subscribeVoices(onUpdate);
  }

  private cleanupAudioElement(): void {
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.onended = null;
        this.currentAudio.onerror = null;
      } catch {
        // Ignore audio teardown errors
      }
      this.currentAudio = null;
    }
    if (this.currentAudioUrl) {
      try {
        URL.revokeObjectURL(this.currentAudioUrl);
      } catch {
        // Ignore revoke errors
      }
      this.currentAudioUrl = null;
    }
  }

  speak(replyText: string, lang: 'en' | 'hi' | 'gu', settings: TtsSettings, callbacks?: TtsCallbacks): boolean {
    if (!settings.enabled || !replyText.trim()) {
      callbacks?.onEnd?.();
      return false;
    }

    const spokenText = normalizeTextForSpeech(replyText, lang);
    if (!spokenText) {
      callbacks?.onEnd?.();
      return false;
    }

    // If user explicitly chose a local browser voice (not 'auto' and not 'gemini:*'), honor it directly
    if (settings.voiceURI && settings.voiceURI !== 'auto' && !settings.voiceURI.startsWith('gemini:')) {
      this.stop();
      return this.deviceFallback.speak(replyText, lang, settings, callbacks);
    }

    const myReqId = ++this.requestSeq;
    this.cleanupAudioElement();
    this.deviceFallback.stop();
    callbacks?.onStart?.();

    const selectedGeminiVoice = settings.voiceURI.startsWith('gemini:')
      ? settings.voiceURI.slice('gemini:'.length)
      : settings.geminiVoice || 'Kore';

    void (async () => {
      try {
        const res = await apiFetch<VoiceTtsResponse>('/api/voice/tts', {
          method: 'POST',
          body: JSON.stringify({
            text: spokenText,
            language: lang,
            voiceName: selectedGeminiVoice,
          }),
        });

        if (myReqId !== this.requestSeq) return;

        if (res.ok && res.audioBase64 && typeof Audio !== 'undefined') {
          const blob = base64ToWavBlob(res.audioBase64, res.mimeType || 'audio/wav');
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audio.playbackRate = Math.min(1.25, Math.max(0.8, settings.rate || 0.98));
          this.currentAudio = audio;
          this.currentAudioUrl = url;

          audio.onended = () => {
            if (myReqId === this.requestSeq) {
              this.cleanupAudioElement();
              callbacks?.onEnd?.();
            }
          };
          audio.onerror = () => {
            if (myReqId === this.requestSeq) {
              this.cleanupAudioElement();
              callbacks?.onFallback?.('Audio playback failed in browser; trying device voice.');
              this.deviceFallback.speak(replyText, lang, settings, callbacks);
            }
          };

          try {
            callbacks?.onProviderUsed?.('gemini', `${res.voiceName || selectedGeminiVoice} (${res.model || 'gemini-tts'})`);
            await audio.play();
            return;
          } catch {
            this.cleanupAudioElement();
            if (myReqId !== this.requestSeq) return;
            callbacks?.onFallback?.('Browser blocked auto-play audio; tap Replay or enable device speech.');
            callbacks?.onEnd?.();
            return;
          }
        }

        const reason = res.reason || 'AI speech unavailable; using device voice fallback.';
        callbacks?.onFallback?.(reason);
        this.deviceFallback.speak(replyText, lang, settings, callbacks);
      } catch (err) {
        if (myReqId !== this.requestSeq) return;
        const msg = err instanceof Error ? err.message : 'Speech request failed; using device voice fallback.';
        callbacks?.onFallback?.(msg);
        this.deviceFallback.speak(replyText, lang, settings, callbacks);
      }
    })();

    return true;
  }

  stop(): void {
    this.requestSeq++;
    this.cleanupAudioElement();
    this.deviceFallback.stop();
  }
}

let activeTtsProvider: TtsProvider = new GeminiBackendTtsProvider();

export function registerTtsProvider(provider: TtsProvider): void {
  activeTtsProvider = provider;
}

export function getActiveTtsProvider(): TtsProvider {
  return activeTtsProvider;
}

export function stopSpeakingAll(): void {
  activeTtsProvider.stop();
  if (isDeviceSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

export function speakWithSettings(
  replyText: string,
  lang: 'en' | 'hi' | 'gu',
  settings: TtsSettings,
  callbacks?: TtsCallbacks
): boolean {
  return activeTtsProvider.speak(replyText, lang, settings, callbacks);
}
