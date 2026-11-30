import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Ear,
  FileText,
  History,
  Keyboard,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch } from '../lib/api';
import {
  GEMINI_VOICE_OPTIONS,
  isTtsSupported,
  loadTtsSettings,
  saveTtsSettings,
  speakWithSettings,
  stopSpeakingAll,
  subscribeTtsVoices,
  TtsSettings,
} from '../lib/tts';
import {
  AiStatus,
  ChatMessageItem,
  CommandCandidate,
  CommandResponse,
  CustomerHistoryPayload,
  GeneratedBill,
  PayrollBreakdown,
  PersonContact,
  VoiceTranscribeResponse,
} from '../types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

interface VoiceConsoleProps {
  businessId?: string;
  onExecuted: () => void;
  onInspectAudit?: (auditId: string) => void;
  onOpenBillModal?: (bill: GeneratedBill, contacts: PersonContact[]) => void;
  compact?: boolean;
}

const WAVE_HEIGHTS = [16, 26, 36, 22, 40, 28, 34, 20, 14];
const WAKE_PHRASE_REGEX =
  /(?:^|[\s,।.!?])(?:(?:hey|hi|ok|okay|hello|हे|अरे)\s*)?(?:vaani|vani|वाणी|वानी)(?:$|[\s,।.!?])(.*)$/i;

function playSoftActivationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.23);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 350);
  } catch {
    // Ignore audio context restrictions
  }
}

function formatMsgTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const VoiceConsole: React.FC<VoiceConsoleProps> = ({
  businessId,
  onExecuted,
  onInspectAudit,
  onOpenBillModal,
  compact = false,
}) => {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [autoMode, setAutoMode] = useState(true);
  const [speechLang, setSpeechLang] = useState<'hi-IN' | 'gu-IN' | 'en-IN'>('hi-IN');

  const [ttsSettings, setTtsSettings] = useState<TtsSettings>(() => loadTtsSettings());
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showVoiceControls, setShowVoiceControls] = useState(false);
  const [ttsFallbackNote, setTtsFallbackNote] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [isListening, setIsListening] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [detectedSpeechInfo, setDetectedSpeechInfo] = useState<string | null>(null);
  const [keyboardReady, setKeyboardReady] = useState(false);
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [wakeActive, setWakeActive] = useState(false);
  const [wakeTriggered, setWakeTriggered] = useState(false);

  const [micPermission, setMicPermission] = useState<MicPermissionState>('prompt');
  const [loading, setLoading] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [hasActiveFlow, setHasActiveFlow] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [reviewBeforeSend, setReviewBeforeSend] = useState(false);
  const [transcriptReview, setTranscriptReview] = useState<'none' | 'manual_review' | 'low_confidence'>('none');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const commandRecRef = useRef<SpeechRecognitionLike | null>(null);
  const wakeRecRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const manualStopRef = useRef(false);
  const hasFinalSpeechRef = useRef(false);
  const lowConfidenceRef = useRef(false);
  const reviewBeforeSendRef = useRef(false);
  const latestTranscriptRef = useRef('');
  const baseTextRef = useRef('');
  const wakeEnabledRef = useRef(false);
  const isListeningRef = useRef(false);
  const wakeErrorCountRef = useRef(0);

  const ttsSupported = isTtsSupported();
  const ttsEnabled = ttsSettings.enabled;

  useEffect(() => {
    wakeEnabledRef.current = wakeEnabled;
  }, [wakeEnabled]);

  useEffect(() => {
    reviewBeforeSendRef.current = reviewBeforeSend;
  }, [reviewBeforeSend]);

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ai?: AiStatus } | null) => {
        if (active && data?.ai) setAiStatus(data.ai);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [businessId]);

  useEffect(() => {
    const unsub = subscribeTtsVoices(setVoices);
    const syncSettings = () => setTtsSettings(loadTtsSettings());
    window.addEventListener('vaanios_tts_changed', syncSettings);
    return () => {
      unsub();
      window.removeEventListener('vaanios_tts_changed', syncSettings);
    };
  }, []);

  const updateTts = useCallback((patch: Partial<TtsSettings>) => {
    const next = saveTtsSettings(patch);
    setTtsSettings(next);
    window.dispatchEvent(new Event('vaanios_tts_changed'));
  }, []);

  const stopSpeaking = useCallback(() => {
    stopSpeakingAll();
    setIsSpeaking(false);
  }, []);

  const speakReply = useCallback(
    (replyText: string, lang: 'en' | 'hi' | 'gu', forceReplay = false) => {
      setTtsFallbackNote(null);
      if (!forceReplay && !ttsSettings.enabled) return;
      const effectiveSettings = forceReplay ? { ...ttsSettings, enabled: true } : ttsSettings;
      speakWithSettings(replyText, lang, effectiveSettings, {
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
        onFallback: (reason) => setTtsFallbackNote(reason || t.tts.fallbackNotice),
      });
    },
    [t.tts.fallbackNotice, ttsSettings]
  );

  const loadChatMessages = useCallback(async () => {
    setLoadingChat(true);
    try {
      const res = await apiFetch<{
        messages: ChatMessageItem[];
        activeFlow: Record<string, unknown> | null;
      }>('/api/chat/messages?limit=80');
      setMessages(res.messages ?? []);
      setHasActiveFlow(Boolean(res.activeFlow));
    } catch {
      // Keep current state on transient failure
    } finally {
      setLoadingChat(false);
    }
  }, []);

  useEffect(() => {
    loadChatMessages();
  }, [loadChatMessages, businessId]);

  useEffect(() => {
    if (messages.length > 0 && !compact) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, compact]);

  const getSpeechCtor = () => {
    if (typeof window === 'undefined') return undefined;
    return (
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition
    );
  };

  const speechSupported = Boolean(getSpeechCtor());
  const mediaRecorderSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';
  const wakeSupported =
    speechSupported &&
    typeof window !== 'undefined' &&
    (window.isSecureContext ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  useEffect(() => {
    if (!speechSupported && !mediaRecorderSupported) {
      setMicPermission('unsupported');
      return;
    }
    let active = true;
    let permStatus: PermissionStatus | null = null;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (!active) return;
          permStatus = status;
          if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
            setMicPermission(status.state);
          }
          status.onchange = () => {
            if (!active) return;
            if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
              setMicPermission(status.state);
            }
          };
        })
        .catch(() => {
          // Permissions API microphone query not supported on some browsers
        });
    }
    return () => {
      active = false;
      if (permStatus) permStatus.onchange = null;
    };
  }, [speechSupported, mediaRecorderSupported]);

  const focusInputBox = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const len = el.value.length;
    try {
      el.setSelectionRange(len, len);
    } catch {
      // Ignore selection errors
    }
  }, []);

  const submitCommand = useCallback(
    async (
      rawCommand: string,
      opts?: { confirmed?: boolean; resolvedPersonId?: string }
    ) => {
      const trimmed = rawCommand.trim();
      if (!trimmed) return;

      stopSpeaking();
      setLoading(true);
      setError(null);
      try {
        const result = await apiFetch<CommandResponse>('/api/commands', {
          method: 'POST',
          body: JSON.stringify({
            rawText: trimmed,
            autoMode,
            confirmed: opts?.confirmed === true,
            resolvedPersonId: opts?.resolvedPersonId,
            skipUserBubble: Boolean(opts?.confirmed || opts?.resolvedPersonId),
          }),
        });

        if (result.aiStatus) {
          setAiStatus(result.aiStatus);
        }
        if (!opts?.resolvedPersonId && !opts?.confirmed) {
          setText('');
        }
        setTranscriptReview('none');
        setKeyboardReady(false);
        await loadChatMessages();
        speakReply(result.reply, result.language);
        if (result.status === 'executed') {
          onExecuted();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t.assistant.failedCommand);
      } finally {
        setLoading(false);
      }
    },
    [autoMode, loadChatMessages, onExecuted, speakReply, stopSpeaking, t.assistant.failedCommand]
  );

  const handleResetFlow = async () => {
    try {
      await submitCommand('Cancel this');
    } catch {
      await apiFetch('/api/chat/reset', { method: 'POST' }).catch(() => {});
      setHasActiveFlow(false);
    }
  };

  const stopWakeRecognition = useCallback(() => {
    const rec = wakeRecRef.current;
    wakeRecRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setWakeActive(false);
  }, []);

  const stopActiveListening = useCallback(() => {
    manualStopRef.current = true;
    const rec = commandRecRef.current;
    commandRecRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setIsListening(false);
    setKeyboardReady(false);
    setWakeTriggered(false);
  }, []);

  const startCommandRecognition = useCallback(
    (opts?: { fromWake?: boolean }) => {
      stopSpeaking();
      const Ctor = getSpeechCtor();
      focusInputBox();

      if (!Ctor) {
        setMicPermission('unsupported');
        setKeyboardReady(true);
        setError(t.assistant.micUnavailable);
        return;
      }

      stopWakeRecognition();
      if (commandRecRef.current) {
        try {
          commandRecRef.current.stop();
        } catch {
          // Ignore
        }
      }

      setError(null);
      setKeyboardReady(false);
      setTranscriptReview('none');
      setWakeTriggered(Boolean(opts?.fromWake));
      manualStopRef.current = false;
      hasFinalSpeechRef.current = false;
      lowConfidenceRef.current = false;
      latestTranscriptRef.current = '';
      baseTextRef.current = text.trim();

      const rec = new Ctor();
      rec.lang = speechLang;
      rec.interimResults = true;
      rec.continuous = false;

      rec.onresult = (event) => {
        let interimOrFinal = '';
        let sawFinal = false;
        let sawLowConf = false;
        for (let i = 0; i < event.results.length; i++) {
          const alt = event.results[i][0];
          interimOrFinal += alt.transcript;
          if (event.results[i].isFinal) {
            sawFinal = true;
            if (typeof alt.confidence === 'number' && alt.confidence > 0 && alt.confidence < 0.72) {
              sawLowConf = true;
            }
          }
        }
        const cleaned = interimOrFinal.trim();
        latestTranscriptRef.current = cleaned;
        if (sawFinal) {
          hasFinalSpeechRef.current = true;
          lowConfidenceRef.current = sawLowConf;
        }

        const combined = baseTextRef.current ? `${baseTextRef.current} ${cleaned}`.trim() : cleaned;
        setText(combined);
        setMicPermission('granted');
      };

      rec.onerror = (ev) => {
        const code = ev?.error || '';
        setIsListening(false);
        setWakeTriggered(false);
        commandRecRef.current = null;

        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setMicPermission('denied');
          setWakeEnabled(false);
          setKeyboardReady(true);
          focusInputBox();
        } else if (code === 'audio-capture') {
          setKeyboardReady(true);
          setError(t.assistant.micUnavailable);
          focusInputBox();
        } else if (code !== 'no-speech' && code !== 'aborted') {
          setKeyboardReady(true);
          setError(t.assistant.micUnavailable);
        }
      };

      rec.onend = () => {
        commandRecRef.current = null;
        setIsListening(false);
        setWakeTriggered(false);
        const captured = latestTranscriptRef.current.trim();
        const combined = baseTextRef.current ? `${baseTextRef.current} ${captured}`.trim() : captured;

        if (!manualStopRef.current && hasFinalSpeechRef.current && combined) {
          if (reviewBeforeSendRef.current || lowConfidenceRef.current) {
            setTranscriptReview(lowConfidenceRef.current ? 'low_confidence' : 'manual_review');
            focusInputBox();
          } else {
            submitCommand(combined);
          }
        }
      };

      commandRecRef.current = rec;
      try {
        rec.start();
        setIsListening(true);
      } catch {
        commandRecRef.current = null;
        setIsListening(false);
        setKeyboardReady(true);
        setError(t.assistant.micUnavailable);
      }
    },
    [focusInputBox, speechLang, stopSpeaking, stopWakeRecognition, submitCommand, t.assistant.micUnavailable, text]
  );

  // Foreground-only experimental "Hey Vaani" listener
  const startWakeRecognition = useCallback(() => {
    const Ctor = getSpeechCtor();
    if (!Ctor || !wakeSupported || !wakeEnabledRef.current || isListeningRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (wakeRecRef.current) return;

    const rec = new Ctor();
    rec.lang = speechLang;
    rec.interimResults = true;
    rec.continuous = true;

    rec.onresult = (event) => {
      let chunk = '';
      for (let i = event.resultIndex ?? 0; i < event.results.length; i++) {
        chunk += ` ${event.results[i][0].transcript}`;
      }
      const normalized = chunk.trim();
      if (!normalized) return;

      const match = normalized.match(WAKE_PHRASE_REGEX);
      if (match) {
        wakeErrorCountRef.current = 0;
        const trailingCommand = (match[1] ?? '').trim();
        playSoftActivationChime();
        stopWakeRecognition();
        focusInputBox();

        if (trailingCommand.length >= 4 && event.results[event.results.length - 1]?.isFinal) {
          setText(trailingCommand);
          submitCommand(trailingCommand);
        } else {
          startCommandRecognition({ fromWake: true });
        }
      }
    };

    rec.onerror = (ev) => {
      const code = ev?.error || '';
      wakeRecRef.current = null;
      setWakeActive(false);

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setMicPermission('denied');
        setWakeEnabled(false);
        return;
      }

      wakeErrorCountRef.current += 1;
      if (wakeErrorCountRef.current >= 3) {
        setWakeEnabled(false);
      }
    };

    rec.onend = () => {
      wakeRecRef.current = null;
      setWakeActive(false);
      if (
        wakeEnabledRef.current &&
        !isListeningRef.current &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        wakeErrorCountRef.current < 3
      ) {
        setTimeout(() => {
          startWakeRecognition();
        }, 350);
      }
    };

    wakeRecRef.current = rec;
    try {
      rec.start();
      setWakeActive(true);
    } catch {
      wakeRecRef.current = null;
      setWakeActive(false);
      setWakeEnabled(false);
    }
  }, [focusInputBox, speechLang, startCommandRecognition, stopWakeRecognition, submitCommand, wakeSupported]);

  useEffect(() => {
    if (wakeEnabled && !isListening && !loading) {
      startWakeRecognition();
    } else {
      stopWakeRecognition();
    }
    return () => {
      stopWakeRecognition();
    };
  }, [wakeEnabled, isListening, loading, startWakeRecognition, stopWakeRecognition]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') {
        stopWakeRecognition();
      } else if (wakeEnabledRef.current && !isListeningRef.current) {
        startWakeRecognition();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [startWakeRecognition, stopWakeRecognition]);

  const stopAudioRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setIsRecordingAudio(false);
  }, []);

  const startAudioRecording = useCallback(async () => {
    stopSpeaking();
    stopWakeRecognition();
    if (isListeningRef.current) {
      stopActiveListening();
    }
    if (!mediaRecorderSupported) {
      setKeyboardReady(true);
      setError(t.assistant.micUnavailable);
      focusInputBox();
      return;
    }

    setError(null);
    setDetectedSpeechInfo(null);
    setKeyboardReady(false);
    setTranscriptReview('none');
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      setMicPermission('granted');

      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        setIsRecordingAudio(false);
        const tracks = mediaStreamRef.current?.getTracks() || [];
        for (const tr of tracks) tr.stop();
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;

        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        audioChunksRef.current = [];

        if (blob.size < 256) {
          setKeyboardReady(true);
          focusInputBox();
          return;
        }

        const reader = new FileReader();
        reader.onloadend = async () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          const audioBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          if (!audioBase64) return;

          setIsTranscribing(true);
          try {
            const res = await apiFetch<VoiceTranscribeResponse>('/api/voice/transcribe', {
              method: 'POST',
              body: JSON.stringify({
                audioBase64,
                mimeType: mime,
                preferredLocale: speechLang,
              }),
            });

            if (res.ok && res.transcript?.trim()) {
              const combined = text.trim()
                ? `${text.trim()} ${res.transcript.trim()}`.trim()
                : res.transcript.trim();
              setText(combined);
              setTranscriptReview(res.confidence === 'low' ? 'low_confidence' : 'manual_review');
              if (res.detectedLanguage) {
                setDetectedSpeechInfo(`${res.detectedLanguage.toUpperCase()} · ${res.model || 'Gemini STT'}`);
              }
              focusInputBox();
            } else {
              setError(res.reason || t.assistant.lowConfidenceWarning);
              setKeyboardReady(true);
              focusInputBox();
            }
          } catch (err) {
            setError(err instanceof Error ? err.message : t.assistant.micUnavailable);
            setKeyboardReady(true);
            focusInputBox();
          } finally {
            setIsTranscribing(false);
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecordingAudio(true);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicPermission('denied');
      } else {
        setError(t.assistant.micUnavailable);
      }
      setKeyboardReady(true);
      focusInputBox();
    }
  }, [
    focusInputBox,
    mediaRecorderSupported,
    speechLang,
    stopActiveListening,
    stopSpeaking,
    stopWakeRecognition,
    t.assistant.lowConfidenceWarning,
    t.assistant.micUnavailable,
    text,
  ]);

  useEffect(() => {
    return () => {
      stopActiveListening();
      stopAudioRecording();
      if (mediaStreamRef.current) {
        for (const tr of mediaStreamRef.current.getTracks()) tr.stop();
        mediaStreamRef.current = null;
      }
      stopWakeRecognition();
      stopSpeaking();
    };
  }, [stopActiveListening, stopAudioRecording, stopSpeaking, stopWakeRecognition]);

  const handleMicTap = () => {
    focusInputBox();
    if (isRecordingAudio) {
      stopAudioRecording();
      return;
    }
    if (isListening) {
      stopActiveListening();
      return;
    }
    if (!speechSupported && mediaRecorderSupported) {
      void startAudioRecording();
      return;
    }
    if (keyboardReady && !speechSupported) {
      setKeyboardReady(false);
      return;
    }
    startCommandRecognition({ fromWake: false });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isListening) {
      stopActiveListening();
    }
    if (isRecordingAudio) {
      stopAudioRecording();
      return;
    }
    submitCommand(text);
  };

  const visibleMessages = compact ? messages.slice(-6) : messages;

  return (
    <section className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 space-y-4">
      {/* Header Row: Vaani Identity + Speech/TTS/Auto Mode Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold text-[#F4F6FA]">{t.assistant.title}</h2>
            {aiStatus && (
              <span
                title={[
                  aiStatus.model ? `Brain: ${aiStatus.model}` : 'Brain: Deterministic fallback',
                  aiStatus.sttModel ? `STT: ${aiStatus.sttModel}` : 'STT: Browser/Keyboard',
                  aiStatus.ttsModel ? `TTS: ${aiStatus.ttsModel}` : 'TTS: Device voice',
                  aiStatus.reason || '',
                ]
                  .filter(Boolean)
                  .join(' | ')}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                  aiStatus.mode === 'gemini'
                    ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-300'
                    : 'border-[#23304F] bg-[#131B2E] text-[#98A4BE]'
                }`}
              >
                <Sparkles className="h-3 w-3 shrink-0" />
                <span>
                  {aiStatus.mode === 'gemini' ? t.assistant.aiActiveLabel : t.assistant.aiFallbackLabel}
                </span>
              </span>
            )}
            {isSpeaking && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-2 py-0.5 text-[11px] font-medium text-[#E8CC75]">
                <Volume2 className="h-3.5 w-3.5 animate-pulse" />
                <span>{t.chat.speakingLabel}</span>
              </span>
            )}
          </div>
          <p className="text-xs text-[#98A4BE] mt-0.5 leading-relaxed">{t.assistant.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSpeaking && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-950/35 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-950/60 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current shrink-0" />
              <span>{t.chat.stopSpeakingBtn}</span>
            </button>
          )}

          {ttsSupported && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (ttsEnabled) stopSpeaking();
                  updateTts({ enabled: !ttsEnabled });
                }}
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  ttsEnabled
                    ? 'border-[#D4AF37]/50 bg-[#D4AF37]/12 text-[#E8CC75]'
                    : 'border-[#23304F] bg-[#131B2E] text-[#98A4BE]'
                }`}
              >
                {ttsEnabled ? <Volume2 className="h-3.5 w-3.5 shrink-0" /> : <VolumeX className="h-3.5 w-3.5 shrink-0" />}
                <span>{ttsEnabled ? t.chat.ttsOn : t.chat.ttsOff}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowVoiceControls((v) => !v)}
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  showVoiceControls
                    ? 'border-[#D4AF37] bg-[#1A2542] text-[#E8CC75]'
                    : 'border-[#23304F] bg-[#131B2E] text-[#C8D2E6] hover:border-[#D4AF37]/40'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.tts.voiceSettingsBtn}</span>
              </button>
            </>
          )}

          <select
            aria-label={t.assistant.speechLangLabel}
            value={speechLang}
            onChange={(e) => setSpeechLang(e.target.value as 'hi-IN' | 'gu-IN' | 'en-IN')}
            className="min-h-[40px] rounded-lg border border-[#23304F] bg-[#131B2E] px-2.5 text-xs font-medium text-[#E2E8F5] focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="hi-IN">{t.assistant.speechHi}</option>
            <option value="gu-IN">{t.assistant.speechGu}</option>
            <option value="en-IN">{t.assistant.speechEn}</option>
          </select>

          <button
            type="button"
            onClick={() => setReviewBeforeSend((v) => !v)}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
              reviewBeforeSend
                ? 'border-[#D4AF37]/50 bg-[#D4AF37]/12 text-[#E8CC75]'
                : 'border-[#23304F] bg-[#131B2E] text-[#98A4BE]'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{t.assistant.reviewBeforeSendLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoMode((v) => !v)}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
              autoMode
                ? 'border-[#D4AF37]/50 bg-[#D4AF37]/12 text-[#E8CC75]'
                : 'border-[#23304F] bg-[#131B2E] text-[#98A4BE]'
            }`}
            title={t.assistant.autoModeTitle}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>{autoMode ? t.assistant.autoModeOn : t.assistant.autoModeOff}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Voice & Accent Controls */}
      {ttsSupported && showVoiceControls && (
        <div className="rounded-xl border border-[#23304F] bg-[#080C17] p-3.5 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-[11px] font-medium text-[#98A4BE]">{t.tts.voiceLabel}</label>
              <select
                value={ttsSettings.voiceURI}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.startsWith('gemini:')) {
                    updateTts({ voiceURI: val, geminiVoice: val.slice('gemini:'.length) as TtsSettings['geminiVoice'] });
                  } else {
                    updateTts({ voiceURI: val });
                  }
                }}
                className="w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="auto">{t.tts.autoVoiceOption}</option>
                <optgroup label={t.tts.aiVoiceGroupLabel}>
                  {GEMINI_VOICE_OPTIONS.map((gv) => (
                    <option key={gv.id} value={`gemini:${gv.id}`}>
                      {gv.label}
                    </option>
                  ))}
                </optgroup>
                {voices.length > 0 && (
                  <optgroup label={t.tts.deviceVoiceGroupLabel}>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#98A4BE]">
                  <span>{t.tts.speedLabel}</span>
                  <span className="font-mono text-[#E8CC75]">{ttsSettings.rate.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.25}
                  step={0.05}
                  value={ttsSettings.rate}
                  onChange={(e) => updateTts({ rate: Number(e.target.value) })}
                  className="w-full accent-[#D4AF37] cursor-pointer"
                />
              </div>
              <button
                type="button"
                onClick={() => speakReply(t.tts.samplePhrase, 'hi')}
                className="min-h-[38px] rounded-lg border border-[#D4AF37]/45 bg-[#131B2E] px-3 text-xs font-medium text-[#E8CC75] hover:border-[#D4AF37] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.tts.testVoiceBtn}
              </button>
            </div>
          </div>
          {(voices.length === 0 || ttsFallbackNote) && (
            <p className="text-[11px] text-[#8D99B5]">
              {voices.length === 0 ? t.tts.noVoicesFound : ttsFallbackNote}
            </p>
          )}
        </div>
      )}

      {!showVoiceControls && ttsFallbackNote && (
        <div className="rounded-lg border border-[#1B253E] bg-[#080C17] px-3 py-1.5 text-[11px] text-[#8D99B5]">
          {ttsFallbackNote}
        </div>
      )}

      {/* Active Guided Flow Banner */}
      {hasActiveFlow && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#141E36] px-3.5 py-2 text-xs text-[#E8CC75]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{t.chat.activeSetupBanner}</span>
          </div>
          <button
            type="button"
            onClick={handleResetFlow}
            className="min-h-[34px] rounded-lg border border-[#D4AF37]/40 bg-[#0D1322] px-2.5 text-[11px] font-semibold text-[#E8CC75] hover:bg-[#1B2542] cursor-pointer"
          >
            {t.chat.cancelFlowBtn}
          </button>
        </div>
      )}

      {/* Conversational AI Chat Thread */}
      <div
        className={`rounded-2xl border border-[#1B253E] bg-[#080C17] p-3 sm:p-4 space-y-3 overflow-y-auto ${
          compact ? 'max-h-[300px]' : 'min-h-[260px] max-h-[52vh]'
        }`}
      >
        {loadingChat && visibleMessages.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#8D99B5]">{t.common.loading}</div>
        ) : visibleMessages.length === 0 ? (
          <div className="flex items-start gap-2.5 max-w-[90%]">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/50 bg-[#141E36] font-display text-xs font-bold text-[#E8CC75]">
              V
            </div>
            <div className="rounded-2xl rounded-tl-sm border border-[#1B253E] bg-[#0D1322] px-3.5 py-2.5 space-y-1">
              <div className="text-sm font-medium text-white">{t.chat.welcomeGreeting}</div>
              <p className="text-xs text-[#98A4BE] leading-relaxed">{t.chat.welcomeSubtext}</p>
            </div>
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            const isUser = msg.sender === 'user';
            const isLast = idx === visibleMessages.length - 1;
            const candidates = Array.isArray(msg.payload?.candidates)
              ? (msg.payload.candidates as CommandCandidate[])
              : undefined;
            const pendingAction = msg.payload?.pendingAction as CommandResponse['pendingAction'] | undefined;
            const guidedStep = msg.payload?.guidedStep as CommandResponse['guidedStep'] | undefined;
            const payrollBreakdown = msg.payload?.payrollBreakdown as PayrollBreakdown | undefined;
            const generatedBill = msg.payload?.bill as GeneratedBill | undefined;
            const customerHistory = msg.payload?.customerHistory as CustomerHistoryPayload | undefined;
            const actionChoices = Array.isArray(msg.payload?.actionChoices)
              ? (msg.payload.actionChoices as Array<{ id: string; label: string; value: string }>)
              : undefined;
            const billContacts = Array.isArray(msg.payload?.contacts)
              ? (msg.payload.contacts as PersonContact[])
              : [];

            if (isUser) {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tr-sm border border-[#D4AF37]/30 bg-[#16213B] px-3.5 py-2.5 text-right">
                    <div className="text-sm text-[#F4F6FA] leading-relaxed text-left">{msg.text}</div>
                    <div className="mt-1 text-[10px] font-mono tabular-nums text-[#8D99B5]">
                      {t.chat.youLabel} · {formatMsgTime(msg.created_at)}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex items-start gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/50 bg-[#141E36] font-display text-xs font-bold text-[#E8CC75]">
                  V
                </div>
                <div className="min-w-0 max-w-[90%] sm:max-w-[82%] rounded-2xl rounded-tl-sm border border-[#1B253E] bg-[#0D1322] px-3.5 py-2.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-[#7E8AA8]">
                    <span>
                      {t.assistant.vaaniName} · {formatMsgTime(msg.created_at)} · {msg.language.toUpperCase()}
                      {msg.intent ? ` · ${msg.intent}` : ''}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => speakReply(msg.text, msg.language, true)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#23304F] bg-[#131B2E] px-2 py-0.5 text-[10px] font-medium text-[#C8D2E6] hover:border-[#D4AF37] hover:text-[#E8CC75] cursor-pointer"
                        >
                          <Volume2 className="h-3 w-3" />
                          <span>{t.chat.replayBtn}</span>
                        </button>
                      )}
                      {msg.audit_id && onInspectAudit && (
                        <button
                          type="button"
                          onClick={() => onInspectAudit(msg.audit_id!)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#23304F] bg-[#131B2E] px-2 py-0.5 text-[10px] font-medium text-[#E8CC75] hover:border-[#D4AF37] cursor-pointer"
                        >
                          <History className="h-3 w-3" />
                          <span>{t.history.inspectAudit}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <p
                    className={`text-sm leading-relaxed ${
                      msg.status === 'error'
                        ? 'text-rose-300'
                        : msg.status === 'needs_clarification' || msg.status === 'needs_confirmation'
                          ? 'text-[#E8CC75]'
                          : 'text-emerald-200'
                    }`}
                  >
                    {msg.text}
                  </p>

                  {/* Explicit Payroll Breakdown Preview Card inside Chat */}
                  {payrollBreakdown && (
                    <div className="rounded-xl border border-[#23304F] bg-[#080C17] p-3 text-xs space-y-1.5">
                      <div className="flex items-center justify-between font-semibold text-[#E8CC75]">
                        <span>
                          {t.chat.payrollPreviewTitle} ({payrollBreakdown.month})
                        </span>
                        <span className="font-mono tabular-nums">
                          {t.chat.netPayableLabel}: ₹{payrollBreakdown.netPayable}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#98A4BE]">{payrollBreakdown.formulaNote}</div>
                      <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums text-[11px] text-[#C8D2E6]">
                        <div>Earned: ₹{payrollBreakdown.earnedSalary}</div>
                        <div>Adv/Ded: ₹{payrollBreakdown.advances + payrollBreakdown.deductions}</div>
                        <div>Paid: ₹{payrollBreakdown.salaryPaid}</div>
                      </div>
                    </div>
                  )}

                  {/* Customer Complete History Summary Card inside Chat */}
                  {customerHistory && (
                    <div className="rounded-xl border border-[#23304F] bg-[#080C17] p-3 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#E8CC75]">
                        <span>
                          {t.chat.customerHistoryTitle} · {customerHistory.customerName} ({customerHistory.customerCode})
                        </span>
                        <span className="font-mono tabular-nums">
                          Due: ₹{customerHistory.outstanding}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px] text-[#C8D2E6]">
                        <div>Billed: ₹{customerHistory.deliveriesTotal}</div>
                        <div>Paid: ₹{customerHistory.paymentsTotal}</div>
                        <div>Entries: {customerHistory.transactionCount}</div>
                      </div>
                      {customerHistory.recentTransactions.length > 0 && (
                        <div className="border-t border-[#162038] pt-1.5 space-y-1">
                          {customerHistory.recentTransactions.slice(0, 4).map((tx) => (
                            <div key={tx.id} className="flex items-center justify-between gap-2 text-[11px] text-[#98A4BE]">
                              <span className="truncate">
                                {tx.tx_date} ·{' '}
                                {tx.tx_type === 'delivery'
                                  ? `${tx.quantity} ${tx.unit_snapshot} ${tx.product_name_snapshot}`
                                  : tx.tx_type}
                              </span>
                              <span className="font-mono tabular-nums text-[#E2E8F5] shrink-0">₹{tx.amount}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Statement Ready -> Open BillReviewModal */}
                  {generatedBill && generatedBill.bill_number && onOpenBillModal && (
                    <button
                      type="button"
                      onClick={() => onOpenBillModal(generatedBill, billContacts)}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#141E36] px-3.5 text-xs font-semibold text-[#E8CC75] hover:bg-[#1B2847] cursor-pointer"
                    >
                      <FileText className="h-4 w-4 shrink-0" />
                      <span>
                        {t.chat.reviewStatementBtn} ({generatedBill.bill_number})
                      </span>
                    </button>
                  )}

                  {/* Clickable Action Choices (Filtered Undo or Transaction Correction) */}
                  {isLast && msg.status === 'needs_clarification' && actionChoices && actionChoices.length > 0 && (
                    <div className="flex flex-col gap-1.5 pt-1">
                      {actionChoices.map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          disabled={loading}
                          onClick={() => submitCommand(ch.value)}
                          className="min-h-[42px] rounded-xl border border-[#D4AF37]/40 bg-[#131B2E] px-3 py-2 text-left text-xs font-medium text-[#E8CC75] hover:border-[#D4AF37] cursor-pointer"
                        >
                          {ch.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Guided Flow Quick-Reply Option Chips */}
                  {isLast && hasActiveFlow && guidedStep?.options && guidedStep.options.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {guidedStep.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          disabled={loading}
                          onClick={() => submitCommand(opt)}
                          className="min-h-[38px] rounded-lg border border-[#D4AF37]/40 bg-[#131B2E] px-3 text-xs font-medium text-[#E8CC75] hover:border-[#D4AF37] cursor-pointer"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Ambiguous Candidate Clarification Buttons */}
                  {isLast && msg.status === 'needs_clarification' && candidates && candidates.length > 0 && (
                    <div className="grid gap-2 pt-1 sm:grid-cols-2">
                      {candidates.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          disabled={loading}
                          onClick={() =>
                            submitCommand(pendingAction?.rawCommand || cand.full_name, {
                              resolvedPersonId: cand.id,
                            })
                          }
                          className="flex min-h-[48px] items-center justify-between gap-3 rounded-xl border border-[#D4AF37]/40 bg-[#131B2E] px-3.5 py-2 text-left hover:border-[#D4AF37] transition cursor-pointer"
                        >
                          <div>
                            <div className="text-sm font-semibold text-white">{cand.full_name}</div>
                            <div className="text-xs text-[#98A4BE] font-mono tabular-nums">
                              {cand.permanent_code} {cand.phone ? `· ${cand.phone}` : ''}
                            </div>
                          </div>
                          <UserCheck className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Sensitive / Destructive Action Confirmation Buttons */}
                  {isLast && msg.status === 'needs_confirmation' && pendingAction && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() =>
                          submitCommand(pendingAction.rawCommand, {
                            confirmed: true,
                            resolvedPersonId: pendingAction.resolvedEntityId,
                          })
                        }
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] transition cursor-pointer"
                      >
                        <Check className="h-4 w-4" />
                        <span>{t.assistant.confirmAction}</span>
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => submitCommand('cancel')}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#23304F] bg-[#131B2E] px-4 text-xs font-medium text-[#C8D2E6] hover:text-white transition cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                        <span>{t.assistant.cancel}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Prominent Vaani Microphone Orb + Active Listening Waveform Stage */}
      <div
        className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${
          isListening || isRecordingAudio
            ? 'border-[#D4AF37] bg-[#121B31]'
            : keyboardReady
              ? 'border-[#D4AF37]/50 bg-[#0A1020]'
              : 'border-[#1B253E] bg-[#080C17]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
          <div className="flex items-center gap-3.5">
            <div className="relative flex items-center justify-center shrink-0">
              {(isListening || isRecordingAudio) && (
                <span
                  aria-hidden="true"
                  className="vaani-orb-ring pointer-events-none absolute inset-0 rounded-full border-2 border-[#D4AF37]/70"
                />
              )}
              <button
                type="button"
                onClick={handleMicTap}
                aria-label={isListening || isRecordingAudio ? t.assistant.stopListening : t.assistant.micButton}
                className={`relative flex h-[64px] w-[64px] items-center justify-center rounded-full border transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8CC75] ${
                  isListening || isRecordingAudio
                    ? 'border-[#E8CC75] bg-gradient-to-br from-[#E8CC75] to-[#B88D1D] text-[#070B14] shadow-lg shadow-[#D4AF37]/25'
                    : micPermission === 'denied'
                      ? 'border-amber-500/50 bg-[#141C30] text-amber-300 hover:border-amber-400'
                      : 'border-[#D4AF37]/60 bg-gradient-to-br from-[#1B2542] to-[#0D1322] text-[#E8CC75] hover:border-[#D4AF37] hover:from-[#222F54]'
                }`}
              >
                {micPermission === 'denied' && !isListening && !isRecordingAudio ? (
                  <MicOff className="h-6 w-6 shrink-0" />
                ) : (
                  <Mic className="h-6 w-6 shrink-0" />
                )}
              </button>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              {isRecordingAudio ? (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-display text-base font-semibold text-[#E8CC75]">
                      {t.assistant.stopTranscribeBtn}
                    </span>
                    <div aria-hidden="true" className="inline-flex h-7 items-center gap-1">
                      {WAVE_HEIGHTS.map((h, idx) => (
                        <span
                          key={idx}
                          className="vaani-wave-bar w-1 rounded-full bg-[#D4AF37]"
                          style={{
                            height: `${Math.round(h * 0.8)}px`,
                            animationDelay: `${idx * 90}ms`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-[#C8D2E6]">{t.assistant.recordingAudioSubtext}</p>
                </>
              ) : isTranscribing ? (
                <>
                  <div className="font-display text-sm font-semibold text-[#E8CC75]">{t.assistant.transcribingLabel}</div>
                  <p className="text-xs text-[#98A4BE]">{t.assistant.noAudioRecordedNote}</p>
                </>
              ) : isListening ? (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-display text-base font-semibold text-[#E8CC75]">
                      {wakeTriggered ? t.assistant.wakeTriggeredGreeting : t.assistant.listeningGreeting}
                    </span>
                    <div aria-hidden="true" className="inline-flex h-7 items-center gap-1">
                      {WAVE_HEIGHTS.map((h, idx) => (
                        <span
                          key={idx}
                          className="vaani-wave-bar w-1 rounded-full bg-[#D4AF37]"
                          style={{
                            height: `${Math.round(h * 0.8)}px`,
                            animationDelay: `${idx * 90}ms`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-[#C8D2E6]">{t.assistant.listeningSubtext}</p>
                </>
              ) : keyboardReady ? (
                <>
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#E8CC75]">
                    <Keyboard className="h-4 w-4 shrink-0" />
                    <span>{t.assistant.keyboardReadyGreeting}</span>
                  </div>
                  <p className="text-xs text-[#98A4BE] leading-relaxed">{t.assistant.keyboardReadySubtext}</p>
                </>
              ) : (
                <>
                  <div className="text-sm font-semibold text-white">
                    “{t.assistant.activationGreeting}” ·{' '}
                    <span className="text-[#E8CC75]">{t.assistant.micButton}</span>
                  </div>
                  <p className="text-xs text-[#98A4BE] leading-relaxed">{t.assistant.tapMicPrompt}</p>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ml-auto shrink-0">
            {mediaRecorderSupported && (
              <button
                type="button"
                disabled={loading || isTranscribing}
                onClick={() => (isRecordingAudio ? stopAudioRecording() : void startAudioRecording())}
                className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  isRecordingAudio
                    ? 'border-rose-500/60 bg-rose-950/45 text-rose-200 hover:bg-rose-950/70'
                    : 'border-[#D4AF37]/45 bg-[#131B2E] text-[#E8CC75] hover:border-[#D4AF37]'
                }`}
              >
                {isRecordingAudio ? (
                  <Square className="h-3.5 w-3.5 fill-current shrink-0" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{isRecordingAudio ? t.assistant.stopTranscribeBtn : t.assistant.recordAudioBtn}</span>
              </button>
            )}

            {(isListening || keyboardReady) && !isRecordingAudio && (
              <button
                type="button"
                onClick={stopActiveListening}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-rose-500/45 bg-rose-950/35 px-4 text-xs font-semibold text-rose-200 hover:bg-rose-950/60 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current shrink-0" />
                <span>{t.assistant.stopListening}</span>
              </button>
            )}

            {wakeSupported && (
              <button
                type="button"
                onClick={() => {
                  wakeErrorCountRef.current = 0;
                  setWakeEnabled((v) => !v);
                }}
                className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-3.5 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  wakeEnabled
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#E8CC75]'
                    : 'border-[#23304F] bg-[#131B2E] text-[#C8D2E6] hover:border-[#D4AF37]/40'
                }`}
              >
                <Ear className="h-3.5 w-3.5 shrink-0" />
                <span>{wakeEnabled ? t.assistant.wakeActiveLabel : t.assistant.wakeToggleLabel}</span>
              </button>
            )}
          </div>
        </div>

        <p className="mt-2.5 border-t border-[#162038] pt-2 text-[11px] text-[#7E8AA8] leading-relaxed">
          {wakeSupported ? t.assistant.wakeForegroundNote : t.assistant.wakeUnsupportedNote}
          {wakeActive ? ` · ${t.assistant.vaaniName}` : ''}
        </p>
      </div>

      {/* Microphone Permission Guidance */}
      {micPermission === 'denied' && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/25 px-3.5 py-3 text-xs text-amber-100">
          <div className="space-y-0.5 max-w-2xl">
            <div className="font-semibold text-amber-200">{t.assistant.permDeniedTitle}</div>
            <p className="text-amber-100/85 leading-relaxed">{t.assistant.permDeniedBody}</p>
          </div>
          <button
            type="button"
            onClick={() => startCommandRecognition({ fromWake: false })}
            className="min-h-[38px] rounded-lg border border-amber-400/50 bg-[#131B2E] px-3 text-xs font-semibold text-amber-200 hover:border-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.assistant.permRetryBtn}
          </button>
        </div>
      )}

      {/* Command Input Box (Android Voice Typing, Wispr Flow, Live Speech, or Keyboard) */}
      <form onSubmit={handleFormSubmit} className="space-y-3">
        {transcriptReview !== 'none' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/45 bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-100">
            <div className="flex flex-wrap items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                {transcriptReview === 'low_confidence'
                  ? t.assistant.lowConfidenceWarning
                  : t.assistant.reviewTranscriptBanner}
              </span>
              {detectedSpeechInfo && (
                <span className="rounded bg-[#131B2E] px-1.5 py-0.5 font-mono text-[10px] text-[#E8CC75]">
                  {t.assistant.detectedLangLabel}: {detectedSpeechInfo}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setText('');
                  setDetectedSpeechInfo(null);
                  setTranscriptReview('none');
                  focusInputBox();
                }}
                className="min-h-[34px] rounded-lg border border-[#23304F] bg-[#131B2E] px-2.5 text-xs font-medium text-[#C8D2E6] hover:text-white cursor-pointer"
              >
                {t.assistant.clearTranscriptBtn}
              </button>
              <button
                type="submit"
                disabled={loading || !text.trim()}
                className="min-h-[34px] rounded-lg bg-[#D4AF37] px-3 text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] cursor-pointer"
              >
                {t.assistant.sendNowBtn}
              </button>
            </div>
          </div>
        )}

        <div className="relative rounded-xl border border-[#23304F] bg-[#080C17] focus-within:border-[#D4AF37] transition-colors">
          <textarea
            ref={textareaRef}
            rows={2}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (transcriptReview !== 'none') setTranscriptReview('none');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (isListening) stopActiveListening();
                submitCommand(text);
              }
            }}
            placeholder={t.assistant.placeholder}
            className="w-full resize-none bg-transparent px-4 pt-3 pb-2 text-[15px] leading-relaxed text-[#F4F6FA] placeholder-[#5F6D8B] focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#162038] px-3 py-2">
            <span className="text-[11px] text-[#7E8AA8]">{t.assistant.noAudioRecordedNote}</span>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={handleMicTap}
                className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-3.5 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  isListening
                    ? 'bg-rose-500/20 text-rose-200 border border-rose-500/50'
                    : 'bg-[#131B2E] text-[#E2E8F5] border border-[#23304F] hover:border-[#D4AF37]/50'
                }`}
              >
                {isListening ? (
                  <Square className="h-3.5 w-3.5 fill-current text-rose-300 shrink-0" />
                ) : (
                  <Mic className="h-4 w-4 text-[#D4AF37] shrink-0" />
                )}
                <span>{isListening ? t.assistant.stopListening : t.assistant.micButton}</span>
              </button>

              <button
                type="submit"
                disabled={loading || !text.trim()}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 text-sm font-semibold text-[#070B14] transition hover:bg-[#E8CC75] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="h-4 w-4 shrink-0" />
                <span>{loading ? t.assistant.processing : t.assistant.send}</span>
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </form>

      {/* Interactive Quick Command Examples */}
      {!compact && (
        <div>
          <div className="text-xs font-medium text-[#98A4BE] mb-2">{t.assistant.examplesHeading}</div>
          <div className="flex flex-wrap gap-2">
            {t.assistant.examples.map((ex) => (
              <button
                key={ex.cmd}
                type="button"
                onClick={() => {
                  setText(ex.cmd);
                  focusInputBox();
                }}
                className="min-h-[38px] rounded-lg border border-[#1E2A45] bg-[#131B2E] px-3 py-1.5 text-left text-xs text-[#C8D2E6] hover:border-[#D4AF37]/50 hover:text-white transition cursor-pointer"
              >
                <span className="text-[#D4AF37] font-medium">{ex.label}:</span> {ex.cmd}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
