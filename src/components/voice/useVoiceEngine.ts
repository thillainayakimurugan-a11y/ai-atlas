"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  detectLanguage,
  getLanguageOption,
  getSpeechRecognitionLocale,
} from "@/lib/language";
import type { SupportedLanguage, VoiceGender, VoiceProviderMode } from "@/types/atlas";

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  }
}

export interface UseVoiceEngineOptions {
  language: SupportedLanguage;
  voiceGender: VoiceGender;
  voiceSpeed: number;
  voiceVolume: number;
  voiceProvider: VoiceProviderMode;
  autoSpeak: boolean;
  onFinalTranscript: (transcript: string) => void;
}

export type MicPermissionState = "unknown" | "granted" | "denied" | "prompt" | "unsupported";

function selectPreferredVoice(
  voices: SpeechSynthesisVoice[],
  language: SupportedLanguage,
  gender: VoiceGender
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const targetPrefix = getLanguageOption(language).ttsPrefix.toLowerCase();

  const langVoices = voices.filter((v) =>
    v.lang.toLowerCase().startsWith(targetPrefix)
  );
  const pool = langVoices.length ? langVoices : voices;

  const femaleHints = [
    "female", "woman", "zira", "samantha", "aria", "jenny", "kalpana",
    "heera", "swara", "pallavi", "valluvar", "shruti", "meera", "google",
  ];
  const maleHints = [
    "male", "man", "david", "mark", "ravi", "madhur", "prabhat",
    "daniel", "alex", "hemant",
  ];
  const hints = gender === "male" ? maleHints : femaleHints;

  const genderMatch = pool.find((v) =>
    hints.some((hint) => v.name.toLowerCase().includes(hint))
  );
  return genderMatch || pool[0];
}

export function useVoiceEngine(options: UseVoiceEngineOptions) {
  const {
    language,
    voiceGender,
    voiceSpeed,
    voiceVolume,
    voiceProvider,
    onFinalTranscript,
  } = options;

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [audioLevel, setAudioLevel] = useState(0);
  const [micPermission, setMicPermission] = useState<MicPermissionState>("unknown");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [availableVoicesCount, setAvailableVoicesCount] = useState(0);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const realtimePcRef = useRef<RTCPeerConnection | null>(null);
  const onFinalRef = useRef(onFinalTranscript);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  // Monitor available synthesis voices
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const syncVoices = () => {
      setAvailableVoicesCount(window.speechSynthesis.getVoices().length);
    };
    syncVoices();
    window.speechSynthesis.addEventListener("voiceschanged", syncVoices);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", syncVoices);
  }, []);

  // Inspect microphone permission status if browser supports Permissions API
  const refreshMicPermission = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission("unsupported");
      return "unsupported" as const;
    }
    try {
      if (navigator.permissions?.query) {
        const res = await navigator.permissions.query({
          name: "microphone" as PermissionName,
        });
        const mapped = res.state as MicPermissionState;
        setMicPermission(mapped);
        res.onchange = () => setMicPermission(res.state as MicPermissionState);
        return mapped;
      }
      setMicPermission("prompt");
      return "prompt" as const;
    } catch {
      setMicPermission("prompt");
      return "prompt" as const;
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initMicStatus() {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        if (active) setMicPermission("unsupported");
        return;
      }
      try {
        if (navigator.permissions?.query) {
          const res = await navigator.permissions.query({
            name: "microphone" as PermissionName,
          });
          if (active) {
            setMicPermission(res.state as MicPermissionState);
          }
          res.onchange = () => {
            if (active) setMicPermission(res.state as MicPermissionState);
          };
          return;
        }
        if (active) setMicPermission("prompt");
      } catch {
        if (active) setMicPermission("prompt");
      }
    }
    void initMicStatus();
    return () => {
      active = false;
    };
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startAudioMeter = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermission("granted");
      mediaStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i += 1) {
          sum += dataArray[i];
        }
        const normalized = Math.min(1, sum / (dataArray.length * 90));
        setAudioLevel(normalized);
        animFrameRef.current = requestAnimationFrame(tick);
      };
      tick();
      return true;
    } catch (err: unknown) {
      setMicPermission("denied");
      setVoiceError(
        err instanceof Error
          ? `Microphone access denied: ${err.message}`
          : "Microphone permission was denied."
      );
      return false;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (rawText: string, detectedLang?: SupportedLanguage) => {
      if (isMuted) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

      const cleanText = rawText
        .replace(/```[\s\S]*?```/g, " code snippet ")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_#`~>]/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!cleanText) return;

      window.speechSynthesis.cancel();
      const voices = window.speechSynthesis.getVoices();
      const hasTamilScript = /[\u0B80-\u0BFF]/.test(cleanText);
      const hasLatinText = /[A-Za-z]{2,}/.test(cleanText);

      // If bilingual response contains both Tamil script and English text, speak Tamil lines with Tamil voice and English lines with English voice
      if (
        (detectedLang === "ta_en" || language === "ta_en") &&
        hasTamilScript &&
        hasLatinText
      ) {
        const segments = cleanText
          .split(/(?<=[.!?।])\s+|(?=\*\*?English)|(?=English:)|(?=தமிழ்)/i)
          .map((s) => s.trim())
          .filter(Boolean);

        const queue = segments.length > 0 ? segments : [cleanText];
        queue.forEach((seg, idx) => {
          const segLang: SupportedLanguage = /[\u0B80-\u0BFF]/.test(seg) ? "ta" : "en";
          const utt = new SpeechSynthesisUtterance(seg);
          utt.lang = getSpeechRecognitionLocale(segLang);
          utt.rate = Math.min(1.8, Math.max(0.6, voiceSpeed));
          utt.volume = Math.min(1, Math.max(0, voiceVolume));
          const chosen = selectPreferredVoice(voices, segLang, voiceGender);
          if (chosen) utt.voice = chosen;
          if (idx === 0) utt.onstart = () => setIsSpeaking(true);
          if (idx === queue.length - 1) {
            utt.onend = () => setIsSpeaking(false);
            utt.onerror = () => setIsSpeaking(false);
          }
          window.speechSynthesis.speak(utt);
        });
        return;
      }

      const utterance = new SpeechSynthesisUtterance(cleanText);
      const scriptDetected = detectLanguage(cleanText);
      const langToUse: SupportedLanguage =
        scriptDetected === "ta"
          ? "ta"
          : detectedLang === "ta"
            ? "ta"
            : language === "ta"
              ? "ta"
              : "en";
      utterance.lang = getSpeechRecognitionLocale(langToUse);
      utterance.rate = Math.min(1.8, Math.max(0.6, voiceSpeed));
      utterance.volume = Math.min(1, Math.max(0, voiceVolume));

      const chosen = selectPreferredVoice(voices, langToUse, voiceGender);
      if (chosen) {
        utterance.voice = chosen;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [isMuted, language, voiceGender, voiceSpeed, voiceVolume]
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    stopAudioMeter();
    setIsListening(false);
  }, [stopAudioMeter]);

  const disconnectOpenAIRealtime = useCallback(() => {
    if (realtimePcRef.current) {
      realtimePcRef.current.close();
      realtimePcRef.current = null;
    }
    setRealtimeConnected(false);
    stopAudioMeter();
    setIsListening(false);
  }, [stopAudioMeter]);

  const connectOpenAIRealtime = useCallback(async () => {
    setVoiceError(null);
    const micOk = await startAudioMeter();
    if (!micOk || !mediaStreamRef.current) return;

    try {
      const tokenRes = await fetch("/api/voice/realtime-token", { method: "POST" });
      const tokenData = (await tokenRes.json()) as {
        clientSecret?: string;
        model?: string;
        error?: string;
      };
      if (!tokenRes.ok || !tokenData.clientSecret) {
        throw new Error(tokenData.error || "Failed to start OpenAI Realtime session.");
      }

      const pc = new RTCPeerConnection();
      realtimePcRef.current = pc;

      const remoteAudio = document.createElement("audio");
      remoteAudio.autoplay = true;
      pc.ontrack = (event) => {
        remoteAudio.srcObject = event.streams[0];
        setIsSpeaking(true);
      };

      mediaStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, mediaStreamRef.current!);
      });

      const dc = pc.createDataChannel("oai-events");
      dc.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as {
            type?: string;
            transcript?: string;
            delta?: string;
          };
          if (payload.type === "conversation.item.input_audio_transcription.completed" && payload.transcript) {
            setLiveTranscript(payload.transcript);
          } else if (payload.type === "response.audio_transcript.delta" && payload.delta) {
            setIsSpeaking(true);
          } else if (payload.type === "response.done") {
            setIsSpeaking(false);
          }
        } catch {
          // Ignore non-JSON control events
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const sdpResponse = await fetch(
        `https://api.openai.com/v1/realtime?model=${encodeURIComponent(
          tokenData.model || "gpt-4o-realtime-preview"
        )}`,
        {
          method: "POST",
          body: offer.sdp,
          headers: {
            Authorization: `Bearer ${tokenData.clientSecret}`,
            "Content-Type": "application/sdp",
          },
        }
      );

      if (!sdpResponse.ok) {
        throw new Error(`OpenAI Realtime WebRTC handshake failed (${sdpResponse.status}).`);
      }

      const answerSdp = await sdpResponse.text();
      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
      setRealtimeConnected(true);
      setIsListening(true);
    } catch (error: unknown) {
      disconnectOpenAIRealtime();
      setVoiceError(
        error instanceof Error ? error.message : "OpenAI Realtime connection failed."
      );
    }
  }, [disconnectOpenAIRealtime, startAudioMeter]);

  const startListening = useCallback(async () => {
    setVoiceError(null);
    // Natural interruption (barge-in): immediately stop ATLAS if currently speaking
    stopSpeaking();

    if (voiceProvider === "openai_realtime") {
      await connectOpenAIRealtime();
      return;
    }

    const SpeechRecognitionCtor =
      typeof window !== "undefined"
        ? window.SpeechRecognition || window.webkitSpeechRecognition
        : undefined;

    if (!SpeechRecognitionCtor) {
      setVoiceError(
        "Speech recognition is not supported in this browser. Please use Chrome, Edge, or enable OpenAI Realtime in Settings."
      );
      return;
    }

    const micOk = await startAudioMeter();
    if (!micOk) return;

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = getSpeechRecognitionLocale(language);

    let accumulatedFinal = "";

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript || "";
        if (result.isFinal) {
          accumulatedFinal += `${text} `;
        } else {
          interim += text;
        }
      }
      setLiveTranscript((accumulatedFinal + interim).trim());
    };

    recognition.onerror = (event: { error: string }) => {
      if (event.error !== "no-speech" && event.error !== "aborted") {
        setVoiceError(`Voice input error: ${event.error}`);
      }
      stopListening();
    };

    recognition.onend = () => {
      const finalClean = accumulatedFinal.trim();
      setIsListening(false);
      stopAudioMeter();
      recognitionRef.current = null;
      if (finalClean) {
        setLiveTranscript("");
        onFinalRef.current(finalClean);
      }
    };

    recognitionRef.current = recognition;
    setLiveTranscript("");
    setIsListening(true);
    recognition.start();
  }, [
    connectOpenAIRealtime,
    language,
    startAudioMeter,
    stopAudioMeter,
    stopListening,
    stopSpeaking,
    voiceProvider,
  ]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (next) stopSpeaking();
      return next;
    });
  }, [stopSpeaking]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
      disconnectOpenAIRealtime();
    };
  }, [disconnectOpenAIRealtime, stopListening, stopSpeaking]);

  return {
    isListening,
    isSpeaking,
    isMuted,
    liveTranscript,
    audioLevel,
    micPermission,
    voiceError,
    realtimeConnected,
    availableVoicesCount,
    startListening,
    stopListening,
    disconnectOpenAIRealtime,
    speak,
    stopSpeaking,
    toggleMute,
    refreshMicPermission,
    clearVoiceError: () => setVoiceError(null),
  };
}
