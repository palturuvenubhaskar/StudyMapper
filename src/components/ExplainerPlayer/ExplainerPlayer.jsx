import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Captions,
  Volume2,
  VolumeX,
  RefreshCw,
  X,
  Sparkles,
} from 'lucide-react';
import remarkMath from 'remark-math';
import remarkGfm from 'remark-gfm';
import rehypeKatex from 'rehype-katex';
import MermaidRenderer from '../MarkdownRenderer/MermaidRenderer';
import MarkdownRenderer from '../MarkdownRenderer/MarkdownRenderer';
import './ExplainerPlayer.css';

const SPEEDS = [1, 1.25, 1.5];

export default function ExplainerPlayer({
  slides = [],
  topicTitle = 'Visual Explainer',
  compact = false,
  onClose,
  onRegenerate,
  isGenerating = false,
}) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);

  const tokenRef = useRef(0);
  const timerRef = useRef(null);
  const slidesRef = useRef(slides);
  const autoAdvanceRef = useRef(autoAdvance);
  const mutedRef = useRef(muted);
  const speedRef = useRef(speed);

  useEffect(() => {
    slidesRef.current = slides;
    setSlideIndex((prev) => (prev >= slides.length ? 0 : prev));
  }, [slides]);

  useEffect(() => {
    autoAdvanceRef.current = autoAdvance;
  }, [autoAdvance]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  const clearTimersAndSpeech = useCallback(() => {
    tokenRef.current += 1;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => {
    return () => clearTimersAndSpeech();
  }, [clearTimersAndSpeech]);

  const playSlideAt = useCallback(
    (idx) => {
      const list = slidesRef.current;
      if (!list || list.length === 0) return;

      if (idx < 0 || idx >= list.length) {
        clearTimersAndSpeech();
        setIsPlaying(false);
        return;
      }

      clearTimersAndSpeech();
      const token = ++tokenRef.current;
      const slide = list[idx];
      setSlideIndex(idx);
      setIsPlaying(true);

      const advanceNext = () => {
        if (token !== tokenRef.current) return;
        if (autoAdvanceRef.current && idx + 1 < slidesRef.current.length) {
          playSlideAt(idx + 1);
        } else {
          setIsPlaying(false);
        }
      };

      const canUseTts =
        !mutedRef.current &&
        typeof window !== 'undefined' &&
        Boolean(window.speechSynthesis && typeof SpeechSynthesisUtterance === 'function');

      if (canUseTts && slide.narration) {
        try {
          const utt = new SpeechSynthesisUtterance(slide.narration);
          utt.rate = speedRef.current;
          utt.onend = advanceNext;
          utt.onerror = advanceNext;
          window.speechSynthesis.speak(utt);
          return;
        } catch {
          // Non-constructable SpeechSynthesisUtterance fallback -> timer cadence below
        }
      }

      const ms = Math.round(((slide.durationHint || 6) * 1000) / speedRef.current);
      timerRef.current = setTimeout(advanceNext, ms);
    },
    [clearTimersAndSpeech]
  );

  const handleTogglePlay = () => {
    if (isPlaying) {
      clearTimersAndSpeech();
      setIsPlaying(false);
    } else {
      playSlideAt(slideIndex);
    }
  };

  const handleSelectSlide = (nextIdx) => {
    const bounded = Math.max(0, Math.min(slides.length - 1, nextIdx));
    if (isPlaying) {
      playSlideAt(bounded);
    } else {
      clearTimersAndSpeech();
      setSlideIndex(bounded);
    }
  };

  if (!slides || slides.length === 0) return null;

  const activeSlide = slides[slideIndex] || slides[0];

  return (
    <section
      className={`ep-shell ${compact ? 'is-compact' : ''}`}
      data-testid="explainer-player"
      aria-label={`Visual explainer for ${topicTitle}`}
    >
      <header className="ep-head">
        <div className="ep-head-title">
          <Sparkles size={15} className="ep-spark" aria-hidden="true" />
          <strong>{topicTitle}</strong>
          <span className="ep-counter tabular-nums">
            Slide {slideIndex + 1} / {slides.length}
          </span>
        </div>

        <div className="ep-head-actions">
          {onRegenerate && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onRegenerate}
              disabled={isGenerating}
            >
              <RefreshCw size={13} aria-hidden="true" />
              Rebuild
            </button>
          )}
          {onClose && (
            <button
              type="button"
              className="ep-close-btn"
              onClick={() => {
                clearTimersAndSpeech();
                onClose();
              }}
              aria-label="Close visual explainer"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      <div className="ep-stage">
        <h3 className="ep-slide-title">{activeSlide.title}</h3>

        <div className="ep-visual-grid">
          <div className="ep-diagram-box">
            {activeSlide.visualKind === 'mermaid' && activeSlide.mermaidOrSvgVisual ? (
              <MermaidRenderer chart={activeSlide.mermaidOrSvgVisual} />
            ) : (
              <div className="markdown-body ep-md-visual">
                <MarkdownRenderer
                  remarkPlugins={[remarkMath, remarkGfm]}
                  rehypePlugins={[rehypeKatex]}
                >
                  {activeSlide.mermaidOrSvgVisual || activeSlide.narration}
                </MarkdownRenderer>
              </div>
            )}
          </div>

          {activeSlide.keyPoints?.length > 0 && (
            <ul className="ep-callouts">
              {activeSlide.keyPoints.map((pt, i) => (
                <li key={i}>
                  <span className="ep-callout-num tabular-nums">{i + 1}</span>
                  <div className="markdown-body">
                    <MarkdownRenderer
                      remarkPlugins={[remarkMath, remarkGfm]}
                      rehypePlugins={[rehypeKatex]}
                    >
                      {pt}
                    </MarkdownRenderer>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {showCaptions && activeSlide.narration && (
          <div className="ep-captions" data-testid="explainer-captions">
            <Captions size={14} aria-hidden="true" />
            <p>{activeSlide.narration}</p>
          </div>
        )}
      </div>

      <div className="ep-timeline">
        <input
          type="range"
          min={0}
          max={Math.max(0, slides.length - 1)}
          value={slideIndex}
          onChange={(e) => handleSelectSlide(parseInt(e.target.value, 10))}
          aria-label="Timeline scrubber"
          className="ep-scrubber"
        />
        <div className="ep-step-dots" role="tablist" aria-label="Slide sequence">
          {slides.map((s, idx) => (
            <button
              key={s.id || idx}
              type="button"
              role="tab"
              aria-selected={idx === slideIndex}
              className={`ep-step-dot ${idx === slideIndex ? 'is-active' : ''}`}
              onClick={() => handleSelectSlide(idx)}
              title={s.title}
            >
              {idx + 1}
            </button>
          ))}
        </div>
      </div>

      <footer className="ep-controls">
        <div className="ep-transport">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleSelectSlide(slideIndex - 1)}
            disabled={slideIndex === 0}
            aria-label="Previous slide"
          >
            <ChevronLeft size={15} />
          </button>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause narration' : 'Play narration'}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleSelectSlide(slideIndex + 1)}
            disabled={slideIndex >= slides.length - 1}
            aria-label="Next slide"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <div className="ep-toggles">
          <button
            type="button"
            className={`ep-chip ${autoAdvance ? 'is-on' : ''}`}
            onClick={() => setAutoAdvance((v) => !v)}
            aria-pressed={autoAdvance}
          >
            Auto-advance
          </button>

          <button
            type="button"
            className={`ep-chip ${showCaptions ? 'is-on' : ''}`}
            onClick={() => setShowCaptions((v) => !v)}
            aria-pressed={showCaptions}
          >
            Captions
          </button>

          <button
            type="button"
            className="ep-chip"
            onClick={() => {
              if (!muted) clearTimersAndSpeech();
              setMuted((m) => !m);
            }}
            aria-label={muted ? 'Unmute narration' : 'Mute narration'}
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>

          <div className="ep-speeds" role="group" aria-label="Narration speed">
            {SPEEDS.map((r) => (
              <button
                key={r}
                type="button"
                className={`ep-chip ${speed === r ? 'is-on' : ''}`}
                onClick={() => setSpeed(r)}
              >
                {r}x
              </button>
            ))}
          </div>
        </div>
      </footer>
    </section>
  );
}
