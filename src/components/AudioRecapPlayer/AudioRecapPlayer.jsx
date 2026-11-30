import {
  Play,
  Pause,
  Square,
  SkipBack,
  SkipForward,
  RefreshCw,
  Headphones,
  Loader,
} from 'lucide-react';
import {
  AUDIO_RECAP_FORMATS,
  AUDIO_SPEEDS,
  getSpeakerProfile,
} from '../../core/audio/audioRecapEngine';
import { useAudioRecap } from './AudioRecapContext';
import './AudioRecapPlayer.css';

export default function AudioRecapPlayer({
  topicId,
  topicTitle,
  format = 'podcast',
  onFormatChange,
  localRecap,
  isGenerating = false,
  onRegenerate,
}) {
  const {
    recap: activeRecap,
    currentIndex,
    isPlaying,
    isPaused,
    speed,
    loadRecap,
    play,
    pause,
    stop,
    seekSegment,
    jumpToChapter,
    setSpeed,
  } = useAudioRecap();

  const isCurrentTopicActive = Boolean(activeRecap && activeRecap.topicId === topicId);
  const displayedRecap = localRecap || (isCurrentTopicActive ? activeRecap : null);
  const chapters = displayedRecap?.chapters || [];
  const segments = displayedRecap?.segments || [];
  const activeSegmentIdx = isCurrentTopicActive ? currentIndex : -1;
  const activeSectionKey =
    activeSegmentIdx >= 0 && segments[activeSegmentIdx]
      ? segments[activeSegmentIdx].sectionKey
      : chapters[0]?.sectionKey;

  const ensureLoadedAndRun = (callback) => {
    if (!displayedRecap || !displayedRecap.segments?.length) return;
    if (!isCurrentTopicActive || activeRecap?.id !== displayedRecap.id || activeRecap?.format !== displayedRecap.format) {
      loadRecap({
        ...displayedRecap,
        topicId,
        topicTitle,
      });
    }
    callback();
  };

  const handlePlayToggle = () => {
    if (isCurrentTopicActive && isPlaying) {
      pause();
    } else if (isCurrentTopicActive && isPaused) {
      play();
    } else if (displayedRecap?.segments?.length) {
      loadRecap(
        {
          ...displayedRecap,
          topicId,
          topicTitle,
        },
        { autoPlay: true }
      );
    }
  };

  const handleSegmentClick = (index) => {
    if (!isCurrentTopicActive) {
      loadRecap(
        {
          ...displayedRecap,
          topicId,
          topicTitle,
        },
        { autoPlay: false }
      );
      setTimeout(() => seekSegment(index), 0);
      return;
    }
    seekSegment(index);
  };

  const handleChapterClick = (sectionKey) => {
    const firstIdx = segments.findIndex((seg) => seg.sectionKey === sectionKey);
    if (firstIdx === -1) return;
    if (!isCurrentTopicActive) {
      loadRecap({ ...displayedRecap, topicId, topicTitle });
      setTimeout(() => seekSegment(firstIdx), 0);
      return;
    }
    jumpToChapter(sectionKey);
  };

  return (
    <div className="ar-player" data-testid="audio-recap-player">
      <div className="ar-format-bar">
        <div className="ar-format-pills" role="group" aria-label="Recap format">
          {AUDIO_RECAP_FORMATS.map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              className={`ar-pill ${format === fmt.id ? 'is-active' : ''}`}
              onClick={() => onFormatChange?.(fmt.id)}
              disabled={isGenerating}
              aria-pressed={format === fmt.id}
            >
              {fmt.label}
            </button>
          ))}
        </div>
        {onRegenerate && (
          <button
            type="button"
            className="btn btn-secondary btn-sm ar-regen-btn"
            onClick={() => onRegenerate(format)}
            disabled={isGenerating}
          >
            {isGenerating ? (
              <Loader size={13} className="spin-icon" aria-hidden="true" />
            ) : (
              <RefreshCw size={13} aria-hidden="true" />
            )}
            {segments.length > 0 ? 'Regenerate' : 'Generate'}
          </button>
        )}
      </div>

      {segments.length > 0 && (
        <>
          <div className="ar-controls">
            <div className="ar-transport">
              <button
                type="button"
                className="ar-ctrl-btn"
                onClick={() =>
                  ensureLoadedAndRun(() => seekSegment(Math.max(0, (activeSegmentIdx >= 0 ? activeSegmentIdx : 0) - 1)))
                }
                disabled={activeSegmentIdx <= 0}
                aria-label="Previous segment"
              >
                <SkipBack size={15} />
              </button>

              <button
                type="button"
                className="ar-play-btn"
                onClick={handlePlayToggle}
                aria-label={isCurrentTopicActive && isPlaying ? 'Pause recap' : 'Play recap'}
              >
                {isCurrentTopicActive && isPlaying ? <Pause size={16} /> : <Play size={16} />}
                <span>
                  {isCurrentTopicActive && isPlaying
                    ? 'Pause'
                    : isCurrentTopicActive && isPaused
                      ? 'Resume'
                      : 'Listen'}
                </span>
              </button>

              <button
                type="button"
                className="ar-ctrl-btn"
                onClick={() =>
                  ensureLoadedAndRun(() =>
                    seekSegment(
                      Math.min(segments.length - 1, (activeSegmentIdx >= 0 ? activeSegmentIdx : 0) + 1)
                    )
                  )
                }
                disabled={activeSegmentIdx >= segments.length - 1}
                aria-label="Next segment"
              >
                <SkipForward size={15} />
              </button>

              {isCurrentTopicActive && (isPlaying || isPaused) && (
                <button
                  type="button"
                  className="ar-ctrl-btn"
                  onClick={stop}
                  aria-label="Stop recap"
                >
                  <Square size={14} />
                </button>
              )}
            </div>

            <div className="ar-speeds" role="group" aria-label="Playback speed">
              {AUDIO_SPEEDS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  className={`ar-speed-btn ${speed === rate ? 'is-active' : ''}`}
                  onClick={() => setSpeed(rate)}
                  aria-pressed={speed === rate}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>

          {chapters.length > 0 && (
            <div className="ar-chapters" role="navigation" aria-label="Recap chapters">
              {chapters.map((chapter) => (
                <button
                  key={chapter.sectionKey}
                  type="button"
                  className={`ar-chapter-pill ${
                    activeSectionKey === chapter.sectionKey ? 'is-active' : ''
                  }`}
                  onClick={() => handleChapterClick(chapter.sectionKey)}
                >
                  <Headphones size={12} aria-hidden="true" />
                  {chapter.title}
                </button>
              ))}
            </div>
          )}

          <div className="ar-transcript" role="list" aria-label="Synced transcript">
            {segments.map((seg, idx) => {
              const isActive = isCurrentTopicActive && idx === currentIndex && (isPlaying || isPaused);
              const speakerMeta = getSpeakerProfile(seg.speaker);

              return (
                <button
                  key={seg.id || idx}
                  type="button"
                  role="listitem"
                  className={`ar-segment ${isActive ? 'is-active' : ''}`}
                  onClick={() => handleSegmentClick(idx)}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <span className={`ar-speaker is-${speakerMeta.badgeColor}`}>{seg.speaker}</span>
                  <span className="ar-segment-text">{seg.text}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
