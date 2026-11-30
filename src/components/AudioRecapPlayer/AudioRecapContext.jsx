import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import { getSpeakerProfile } from '../../core/audio/audioRecapEngine';

const AudioRecapContext = createContext(null);

const pickDistinctVoice = (speaker, voices = []) => {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const englishVoices = voices.filter((v) => /^en/i.test(v.lang || ''));
  const pool = englishVoices.length >= 2 ? englishVoices : voices;
  const lower = String(speaker || '').toLowerCase();
  if (lower === 'expert' && pool.length > 1) return pool[1];
  if (lower === 'professor' && pool.length > 2) return pool[2];
  return pool[0];
};

export function AudioRecapProvider({ children }) {
  const [recap, setRecap] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [speed, setSpeedState] = useState(1);
  const [miniExpanded, setMiniExpanded] = useState(true);
  const [miniDismissed, setMiniDismissed] = useState(false);

  const tokenRef = useRef(0);
  const recapRef = useRef(null);
  const indexRef = useRef(0);
  const speedRef = useRef(1);
  const playingRef = useRef(false);

  useEffect(() => {
    recapRef.current = recap;
  }, [recap]);

  useEffect(() => {
    indexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakSegment = useCallback((targetRecap, idx, rateValue) => {
    if (!targetRecap || !Array.isArray(targetRecap.segments) || targetRecap.segments.length === 0) {
      return;
    }

    if (idx < 0 || idx >= targetRecap.segments.length) {
      tokenRef.current += 1;
      window.speechSynthesis?.cancel?.();
      setIsPlaying(false);
      setIsPaused(false);
      setCurrentIndex(0);
      return;
    }

    const token = ++tokenRef.current;
    window.speechSynthesis?.cancel?.();

    const seg = targetRecap.segments[idx];
    const profile = getSpeakerProfile(seg.speaker);

    setCurrentIndex(idx);
    indexRef.current = idx;
    setIsPlaying(true);
    setIsPaused(false);
    setMiniDismissed(false);

    if (
      typeof window === 'undefined' ||
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }

    const utterance = new SpeechSynthesisUtterance(seg.text);
    const voices = window.speechSynthesis.getVoices?.() || [];
    const voice = pickDistinctVoice(seg.speaker, voices);
    if (voice) utterance.voice = voice;

    utterance.pitch = profile.pitch;
    utterance.rate = Math.max(0.5, Math.min(2.5, rateValue * profile.rateBias));

    utterance.onend = () => {
      if (token !== tokenRef.current) return;
      const latest = recapRef.current;
      if (!latest) return;
      if (idx + 1 < latest.segments.length) {
        speakSegment(latest, idx + 1, speedRef.current);
      } else {
        setIsPlaying(false);
        setIsPaused(false);
      }
    };

    utterance.onerror = () => {
      if (token !== tokenRef.current) return;
      setIsPlaying(false);
      setIsPaused(false);
    };

    window.speechSynthesis.speak(utterance);
  }, []);

  const loadRecap = useCallback(
    (nextRecap, { autoPlay = false } = {}) => {
      tokenRef.current += 1;
      window.speechSynthesis?.cancel?.();
      setRecap(nextRecap);
      recapRef.current = nextRecap;
      setCurrentIndex(0);
      indexRef.current = 0;
      setIsPlaying(false);
      setIsPaused(false);
      setMiniDismissed(false);

      if (autoPlay && nextRecap?.segments?.length > 0) {
        speakSegment(nextRecap, 0, speedRef.current);
      }
    },
    [speakSegment]
  );

  const play = useCallback(
    (overrideIndex) => {
      const active = recapRef.current;
      if (!active?.segments?.length) return;
      if (isPaused && overrideIndex === undefined && window.speechSynthesis?.paused) {
        window.speechSynthesis.resume();
        setIsPaused(false);
        setIsPlaying(true);
        return;
      }
      const targetIdx = typeof overrideIndex === 'number' ? overrideIndex : indexRef.current;
      speakSegment(active, targetIdx, speedRef.current);
    },
    [isPaused, speakSegment]
  );

  const pause = useCallback(() => {
    if (!playingRef.current) return;
    window.speechSynthesis?.pause?.();
    setIsPlaying(false);
    setIsPaused(true);
  }, []);

  const stop = useCallback(() => {
    tokenRef.current += 1;
    window.speechSynthesis?.cancel?.();
    setIsPlaying(false);
    setIsPaused(false);
    setCurrentIndex(0);
    indexRef.current = 0;
  }, []);

  const dismissMiniPlayer = useCallback(() => {
    stop();
    setMiniDismissed(true);
  }, [stop]);

  const seekSegment = useCallback(
    (index) => {
      const active = recapRef.current;
      if (!active?.segments?.length) return;
      speakSegment(active, index, speedRef.current);
    },
    [speakSegment]
  );

  const jumpToChapter = useCallback(
    (sectionKey) => {
      const active = recapRef.current;
      if (!active?.segments?.length) return;
      const idx = active.segments.findIndex((seg) => seg.sectionKey === sectionKey);
      if (idx !== -1) {
        speakSegment(active, idx, speedRef.current);
      }
    },
    [speakSegment]
  );

  const setSpeed = useCallback(
    (nextSpeed) => {
      setSpeedState(nextSpeed);
      speedRef.current = nextSpeed;
      if (playingRef.current && recapRef.current) {
        speakSegment(recapRef.current, indexRef.current, nextSpeed);
      }
    },
    [speakSegment]
  );

  const value = {
    recap,
    currentIndex,
    currentSegment: recap?.segments?.[currentIndex] || null,
    isPlaying,
    isPaused,
    speed,
    miniExpanded,
    setMiniExpanded,
    miniDismissed,
    loadRecap,
    play,
    pause,
    stop,
    dismissMiniPlayer,
    seekSegment,
    jumpToChapter,
    setSpeed,
  };

  return <AudioRecapContext.Provider value={value}>{children}</AudioRecapContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAudioRecap = () => {
  const ctx = useContext(AudioRecapContext);
  if (!ctx) {
    return {
      recap: null,
      currentIndex: 0,
      currentSegment: null,
      isPlaying: false,
      isPaused: false,
      speed: 1,
      miniExpanded: false,
      setMiniExpanded: () => {},
      miniDismissed: true,
      loadRecap: () => {},
      play: () => {},
      pause: () => {},
      stop: () => {},
      dismissMiniPlayer: () => {},
      seekSegment: () => {},
      jumpToChapter: () => {},
      setSpeed: () => {},
    };
  }
  return ctx;
};
