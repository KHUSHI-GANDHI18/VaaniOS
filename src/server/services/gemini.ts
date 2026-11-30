import { GoogleGenAI } from '@google/genai';
import { detectLanguage, LanguageCode } from '../nlp/languages.ts';

export interface AiStatus {
  available: boolean;
  mode: 'gemini' | 'deterministic';
  model: string | null;
  textCandidateModels?: string[];
  sttModel?: string | null;
  ttsModel?: string | null;
  availableModels?: string[];
  quotaExceeded?: boolean;
  verifiedAt?: string;
  reason?: string;
}

export const GEMINI_PREBUILT_VOICES = ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'] as const;
export type GeminiVoiceName = (typeof GEMINI_PREBUILT_VOICES)[number];

interface CachedModelCheck {
  apiKey: string;
  checkedAt: number;
  status: AiStatus;
}

let cachedModelCheck: CachedModelCheck | null = null;
const MODEL_CHECK_TTL_MS = 5 * 60 * 1000;
const ERROR_RETRY_TTL_MS = 45 * 1000;

const PAID_OR_PROHIBITED_MODELS = new Set([
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
  'genie-4',
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

export function getGeminiApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim() || '';
  if (!key || key.includes('MY_')) return '';
  return key;
}

export function createGeminiClient(apiKey?: string): GoogleGenAI | null {
  const key = apiKey || getGeminiApiKey();
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg);
}

function pickSupportedTextModels(modelNames: string[]): string[] {
  const preferredOrder = [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-3.5-flash',
  ];
  const out: string[] = [];
  for (const pref of preferredOrder) {
    if (modelNames.includes(pref) && !out.includes(pref)) out.push(pref);
  }
  for (const m of modelNames) {
    if (
      !out.includes(m) &&
      m.startsWith('gemini-') &&
      !PAID_OR_PROHIBITED_MODELS.has(m) &&
      !/embedding|imagen|tts|transcribe|audio|live|veo|robotics|computer-use|decision|pro|carbon|neon|argon|omni/i.test(m)
    ) {
      out.push(m);
    }
  }
  return out.slice(0, 6);
}

function pickSupportedSttModel(modelNames: string[], textFallback: string | null): string | null {
  if (modelNames.includes('gemini-3.5-transcribe')) return 'gemini-3.5-transcribe';
  return textFallback;
}

function pickSupportedTtsModel(modelNames: string[]): string | null {
  if (modelNames.includes('gemini-3.8-flash-lite-tts')) return 'gemini-3.8-flash-lite-tts';
  if (modelNames.includes('gemini-3.8-flash-tts')) return 'gemini-3.8-flash-tts';
  return null;
}

export function promoteWorkingTextModel(workingModel: string): void {
  if (!cachedModelCheck || !cachedModelCheck.status.available) return;
  const list = cachedModelCheck.status.textCandidateModels ?? [];
  if (cachedModelCheck.status.model !== workingModel) {
    cachedModelCheck.status.model = workingModel;
    cachedModelCheck.status.textCandidateModels = [workingModel, ...list.filter((m) => m !== workingModel)];
  }
}

export function markGeminiTransientFailure(reason: string, quotaExceeded = false): void {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return;
  cachedModelCheck = {
    apiKey,
    checkedAt: Date.now() - MODEL_CHECK_TTL_MS + ERROR_RETRY_TTL_MS,
    status: {
      available: false,
      mode: 'deterministic',
      model: null,
      textCandidateModels: [],
      sttModel: cachedModelCheck?.status.sttModel ?? null,
      ttsModel: cachedModelCheck?.status.ttsModel ?? null,
      quotaExceeded,
      verifiedAt: new Date().toISOString(),
      reason,
    },
  };
}

export async function getVerifiedAiCapabilities(forceRefresh = false): Promise<AiStatus> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      available: false,
      mode: 'deterministic',
      model: null,
      sttModel: null,
      ttsModel: null,
      reason: 'GEMINI_API_KEY is not configured on the server; using deterministic NLU and device voice fallback.',
    };
  }

  const now = Date.now();
  if (
    !forceRefresh &&
    cachedModelCheck &&
    cachedModelCheck.apiKey === apiKey &&
    now - cachedModelCheck.checkedAt < MODEL_CHECK_TTL_MS
  ) {
    return cachedModelCheck.status;
  }

  try {
    const ai = createGeminiClient(apiKey)!;
    const pager = await ai.models.list();
    const names: string[] = [];
    for await (const m of pager) {
      if (m.name) {
        const clean = m.name.replace(/^models\//, '').trim();
        if (clean) names.push(clean);
      }
      if (names.length >= 120) break;
    }

    const textCandidateModels = pickSupportedTextModels(names);
    const textModel = textCandidateModels[0] ?? null;
    const sttModel = pickSupportedSttModel(names, textModel);
    const ttsModel = pickSupportedTtsModel(names);

    const status: AiStatus = textModel
      ? {
          available: true,
          mode: 'gemini',
          model: textModel,
          textCandidateModels,
          sttModel,
          ttsModel,
          availableModels: names.filter((n) => !PAID_OR_PROHIBITED_MODELS.has(n)).slice(0, 25),
          quotaExceeded: false,
          verifiedAt: new Date().toISOString(),
        }
      : {
          available: false,
          mode: 'deterministic',
          model: null,
          textCandidateModels: [],
          sttModel,
          ttsModel,
          verifiedAt: new Date().toISOString(),
          reason: 'No supported free-tier Gemini text model was returned for the configured API key.',
        };

    cachedModelCheck = { apiKey, checkedAt: now, status };
    return status;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini model verification failed';
    const status: AiStatus = {
      available: false,
      mode: 'deterministic',
      model: null,
      sttModel: null,
      ttsModel: null,
      quotaExceeded: isQuotaError(err),
      verifiedAt: new Date().toISOString(),
      reason: msg,
    };
    cachedModelCheck = {
      apiKey,
      checkedAt: now - MODEL_CHECK_TTL_MS + ERROR_RETRY_TTL_MS,
      status,
    };
    return status;
  }
}

function sanitizeAudioMimeType(rawMime: string): string {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  const allowed = new Set([
    'audio/webm',
    'audio/mp4',
    'audio/m4a',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/wave',
    'audio/x-wav',
    'audio/ogg',
    'audio/opus',
    'audio/aac',
    'audio/flac',
  ]);
  if (base === 'audio/wave' || base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/m4a') return 'audio/mp4';
  return allowed.has(base) ? base : 'audio/webm';
}

export async function transcribeAudioWithGemini(params: {
  base64Audio: string;
  mimeType: string;
  preferredLocale?: string;
}): Promise<{
  ok: boolean;
  transcript?: string;
  detectedLanguage?: LanguageCode;
  confidence?: 'high' | 'medium' | 'low';
  model?: string;
  quotaExceeded?: boolean;
  reason?: string;
}> {
  const aiStatus = await getVerifiedAiCapabilities();
  const ai = createGeminiClient();
  const sttModel = aiStatus.sttModel || aiStatus.model;

  if (!ai || !sttModel) {
    return {
      ok: false,
      reason: aiStatus.reason || 'Gemini audio transcription is unavailable; use device microphone or typing.',
      quotaExceeded: aiStatus.quotaExceeded,
    };
  }

  const cleanMime = sanitizeAudioMimeType(params.mimeType || 'audio/webm');
  const localeHint = params.preferredLocale ? ` Expected speaker locale hint (may still mix languages): ${params.preferredLocale}.` : '';
  const prompt = [
    'Transcribe this Indian small-business owner voice audio verbatim.',
    'The speaker may use English, Hindi, Hinglish, Gujarati, Gujlish, or switch languages mid-sentence.',
    'Do NOT translate into another language. Preserve customer/staff names, Indian product names (like Amul Gold, Amul Shakti, Taaza, Dahi), numbers, and dates accurately.',
    'Return ONLY the transcribed text with no commentary or quotes. If there is only silence or unintelligible noise, return an empty string.',
    localeHint,
  ].join(' ');

  const candidateModels = Array.from(new Set([sttModel, aiStatus.model].filter(Boolean) as string[]));

  for (const modelName of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: params.base64Audio,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          abortSignal: AbortSignal.timeout(18000),
        },
      });

      const transcript = (response.text ?? '')
        .trim()
        .replace(/^["'`]+|["'`]+$/g, '')
        .trim();

      if (!transcript) {
        return {
          ok: true,
          transcript: '',
          detectedLanguage: params.preferredLocale?.startsWith('gu')
            ? 'gu'
            : params.preferredLocale?.startsWith('en')
              ? 'en'
              : 'hi',
          confidence: 'low',
          model: modelName,
        };
      }

      const detectedLanguage = detectLanguage(transcript);
      return {
        ok: true,
        transcript,
        detectedLanguage,
        confidence: transcript.length >= 3 ? 'high' : 'low',
        model: modelName,
      };
    } catch (err) {
      if (isQuotaError(err)) {
        markGeminiTransientFailure('Gemini free-tier quota limit reached during audio transcription.', true);
        return {
          ok: false,
          quotaExceeded: true,
          reason: 'Gemini free-tier audio quota reached; please use browser speech or keyboard typing.',
        };
      }
      // Try next verified candidate model if the first model rejected audio format/request
      if (modelName === candidateModels[candidateModels.length - 1]) {
        return {
          ok: false,
          reason: err instanceof Error ? err.message : 'Audio transcription failed.',
        };
      }
    }
  }

  return { ok: false, reason: 'No audio transcription model succeeded.' };
}

export async function synthesizeSpeechWithGemini(params: {
  text: string;
  language: LanguageCode;
  voiceName?: string;
}): Promise<{
  ok: boolean;
  audioBase64?: string;
  mimeType?: string;
  model?: string;
  voiceName?: GeminiVoiceName;
  fallbackToDevice?: boolean;
  quotaExceeded?: boolean;
  reason?: string;
}> {
  const aiStatus = await getVerifiedAiCapabilities();
  const ai = createGeminiClient();
  const ttsModel = aiStatus.ttsModel;

  if (!ai || !ttsModel) {
    return {
      ok: false,
      fallbackToDevice: true,
      quotaExceeded: aiStatus.quotaExceeded,
      reason: aiStatus.reason || 'Gemini TTS model is unavailable; using device voice fallback.',
    };
  }

  const requestedVoice = GEMINI_PREBUILT_VOICES.includes(params.voiceName as GeminiVoiceName)
    ? (params.voiceName as GeminiVoiceName)
    : 'Kore';

  const style =
    params.language === 'gu'
      ? 'Warm, natural Indian business assistant speaking clear Gujarati and Gujlish cleanly'
      : params.language === 'hi'
        ? 'Warm, natural Indian business assistant speaking clear Hindi and Hinglish conversationally'
        : 'Warm, clear, friendly Indian English conversational assistant';

  try {
    const response = await ai.models.generateContent({
      model: ttsModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: params.text,
              speechMetadata: { style },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: requestedVoice },
          },
        },
        abortSignal: AbortSignal.timeout(18000),
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return {
        ok: false,
        fallbackToDevice: true,
        reason: 'Gemini TTS returned no audio data; using device voice fallback.',
      };
    }

    return {
      ok: true,
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
      model: ttsModel,
      voiceName: requestedVoice,
      fallbackToDevice: false,
    };
  } catch (err) {
    const quotaHit = isQuotaError(err);
    if (quotaHit) {
      markGeminiTransientFailure('Gemini free-tier quota limit reached during speech synthesis.', true);
    }
    return {
      ok: false,
      fallbackToDevice: true,
      quotaExceeded: quotaHit,
      reason: quotaHit
        ? 'Gemini free-tier speech quota reached; using device voice fallback.'
        : err instanceof Error
          ? err.message
          : 'Gemini TTS synthesis failed; using device voice fallback.',
    };
  }
}
