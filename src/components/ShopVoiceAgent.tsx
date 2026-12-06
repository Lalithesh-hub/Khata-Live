import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { formatINR, getTodayDateString } from '../shared/money.ts';
import type {
  CustomerDTO,
  EntryType,
  ItemDTO,
  VoiceAgentResponseDTO,
} from '../shared/types.ts';

type TabId =
  | 'dashboard'
  | 'ledger'
  | 'transactions'
  | 'customers'
  | 'stock'
  | 'restock'
  | 'day-end'
  | 'team'
  | 'settings';

interface ShopVoiceAgentProps {
  items: ItemDTO[];
  customers: CustomerDTO[];
  isDayLocked: boolean;
  onCreateEntry: (payload: {
    type: EntryType;
    customerId: string | null;
    itemId: string | null;
    qty: number | null;
    amountPaise: number;
    note: string | null;
    date: string;
  }) => Promise<void>;
  onAddCustomer: (payload: {
    name: string;
    mobile: string;
    creditLimitPaise: number | null;
  }) => Promise<void>;
  onNavigate: (tab: TabId) => void;
}

function normalizeAudioMime(rawMime: string): 'audio/webm' | 'audio/ogg' | 'audio/mp4' | 'audio/mpeg' | 'audio/wav' {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/ogg') return 'audio/ogg';
  if (base === 'audio/mp4' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/mpeg' || base === 'audio/mp3') return 'audio/mpeg';
  if (base === 'audio/wav') return 'audio/wav';
  return 'audio/webm';
}

export default function ShopVoiceAgent({
  items,
  customers,
  isDayLocked,
  onCreateEntry,
  onAddCustomer,
  onNavigate,
}: ShopVoiceAgentProps) {
  const { locale, t, formatError } = useI18n();
  const [open, setOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [muted, setMuted] = useState(false);
  const [inputText, setInputText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [response, setResponse] = useState<VoiceAgentResponseDTO | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const playReplyAudio = (res: VoiceAgentResponseDTO) => {
    if (muted) return;
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    if (res.audioBase64) {
      const audio = new Audio(
        `data:${res.audioMimeType || 'audio/wav'};base64,${res.audioBase64}`,
      );
      audioElRef.current = audio;
      void audio.play().catch(() => {
        speakWithBrowserFallback(res.replyText, res.bcp47);
      });
      return;
    }
    speakWithBrowserFallback(res.replyText, res.bcp47);
  };

  const speakWithBrowserFallback = (text: string, lang: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang || (locale === 'ta' ? 'ta-IN' : 'en-IN');
    window.speechSynthesis.speak(utter);
  };

  const sendToAgent = async (payload: {
    transcript?: string;
    audioBase64?: string;
    audioMimeType?: 'audio/webm' | 'audio/ogg' | 'audio/mp4' | 'audio/mpeg' | 'audio/wav';
  }) => {
    setProcessing(true);
    setErrorMsg(null);
    setSavedNotice(null);
    try {
      const res = await apiFetch<VoiceAgentResponseDTO>('/api/voice/agent', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          locale,
        }),
      });
      setResponse(res);
      playReplyAudio(res);
      if (res.inScope && res.navigateTo && res.intent === 'navigate') {
        onNavigate(res.navigateTo);
      }
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_VOICE_FAILED);
    } finally {
      setProcessing(false);
    }
  };

  const toggleRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg(t.voiceAgent.micDenied);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;

        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result || '');
            const idx = result.indexOf(',');
            resolve(idx >= 0 ? result.slice(idx + 1) : result);
          };
          reader.onerror = () => reject(new Error('audio_read_error'));
          reader.readAsDataURL(blob);
        });

        await sendToAgent({
          audioBase64: base64,
          audioMimeType: normalizeAudioMime(blob.type || 'audio/webm'),
        });
      };

      recorder.start();
      setRecording(true);
    } catch {
      setErrorMsg(t.voiceAgent.micDenied);
      setRecording(false);
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputText.trim();
    if (!text || processing) return;
    setInputText('');
    await sendToAgent({ transcript: text });
  };

  const handleConfirmEntry = async () => {
    if (!response?.draftEntry) return;
    if (isDayLocked) {
      setErrorMsg(t.errors.ERR_DAY_LOCKED);
      return;
    }
    const draft = response.draftEntry;
    if (!draft.amountPaise || draft.amountPaise <= 0) {
      setErrorMsg(t.errors.ERR_INVALID_INPUT);
      return;
    }
    setProcessing(true);
    setErrorMsg(null);
    try {
      await onCreateEntry({
        type: draft.type,
        customerId: draft.customerId || null,
        itemId: draft.type === 'payment_received' ? null : draft.itemId || null,
        qty: draft.type === 'payment_received' ? null : draft.qty || null,
        amountPaise: draft.amountPaise,
        note: draft.note || null,
        date: getTodayDateString(),
      });
      setSavedNotice(t.voiceAgent.entrySaved);
      setResponse((prev) => (prev ? { ...prev, draftEntry: null } : null));
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirmCustomer = async () => {
    if (!response?.draftCustomer) return;
    setProcessing(true);
    setErrorMsg(null);
    try {
      await onAddCustomer(response.draftCustomer);
      setSavedNotice(t.voiceAgent.customerSaved);
      setResponse((prev) => (prev ? { ...prev, draftCustomer: null } : null));
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setProcessing(false);
    }
  };

  const matchedItem = response?.draftEntry?.itemId
    ? items.find((it) => it.id === response.draftEntry?.itemId)
    : null;
  const matchedCustomer = response?.draftEntry?.customerId
    ? customers.find((c) => c.id === response.draftEntry?.customerId)
    : null;

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-testid="shop-voice-open"
          className="fixed bottom-20 right-4 z-40 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-teal-800 lg:bottom-6 lg:right-6"
        >
          <Mic className="h-4 w-4 shrink-0" />
          <span>{t.voiceAgent.buttonLabel}</span>
        </button>
      )}

      {open && (
        <section
          aria-label={t.voiceAgent.title}
          data-testid="shop-voice-panel"
          className="fixed bottom-20 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-md flex-col rounded-xl border border-slate-200 bg-white shadow-xl lg:bottom-6 lg:right-6 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {t.voiceAgent.title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t.voiceAgent.subtitle}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? t.voiceAgent.unmuteVoice : t.voiceAgent.muteVoice}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t.common.close}
                data-testid="shop-voice-close"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="max-h-[60vh] space-y-3 overflow-y-auto p-4">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
              >
                {errorMsg}
              </div>
            )}

            {savedNotice && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"
              >
                {savedNotice}
              </div>
            )}

            <button
              type="button"
              onClick={toggleRecording}
              disabled={processing}
              data-testid="shop-voice-mic"
              className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
                recording ? 'bg-red-600 hover:bg-red-700' : 'bg-teal-700 hover:bg-teal-800'
              }`}
            >
              {recording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span>
                {processing
                  ? t.voiceAgent.processing
                  : recording
                    ? t.voiceAgent.stopRecording
                    : t.voiceAgent.holdToSpeak}
              </span>
            </button>

            {response && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  “{response.transcript}”
                </div>

                <div
                  data-testid="voice-agent-reply"
                  className="text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100"
                >
                  {response.replyText}
                </div>

                {!response.inScope && (
                  <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    {t.voiceAgent.offTopicLabel}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => playReplyAudio(response)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>{t.voiceAgent.replayAudio}</span>
                  </button>

                  {response.navigateTo && (
                    <button
                      type="button"
                      onClick={() => onNavigate(response.navigateTo!)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-teal-700 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:border-teal-400 dark:text-teal-300"
                    >
                      <span>{t.voiceAgent.openTab}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {response.draftEntry && (
                  <div className="space-y-2 rounded-lg border border-teal-200 bg-white p-3 text-xs dark:border-teal-900/60 dark:bg-slate-900">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {t.ledger.types[response.draftEntry.type]}
                      {response.draftEntry.amountPaise
                        ? ` · ${formatINR(response.draftEntry.amountPaise)}`
                        : ''}
                    </div>
                    {(matchedItem || matchedCustomer) && (
                      <div className="text-slate-600 dark:text-slate-300">
                        {matchedItem
                          ? `${locale === 'ta' ? matchedItem.nameTa : matchedItem.nameEn} × ${response.draftEntry.qty || 1}`
                          : ''}
                        {matchedItem && matchedCustomer ? ' · ' : ''}
                        {matchedCustomer ? matchedCustomer.name : ''}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={processing || isDayLocked}
                      onClick={handleConfirmEntry}
                      data-testid="voice-confirm-entry"
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{t.voiceAgent.confirmEntry}</span>
                    </button>
                  </div>
                )}

                {response.draftCustomer && (
                  <div className="space-y-2 rounded-lg border border-teal-200 bg-white p-3 text-xs dark:border-teal-900/60 dark:bg-slate-900">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {response.draftCustomer.name} · {response.draftCustomer.mobile}
                    </div>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={handleConfirmCustomer}
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{t.voiceAgent.confirmCustomer}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleTextSubmit} className="flex gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={t.voiceAgent.inputPlaceholder}
                data-testid="shop-voice-input"
                className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <button
                type="submit"
                disabled={processing || !inputText.trim()}
                data-testid="shop-voice-send"
                aria-label={t.voiceAgent.sendBtn}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-slate-900 px-3 text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-700 dark:hover:bg-teal-800"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </section>
      )}
    </>
  );
}
