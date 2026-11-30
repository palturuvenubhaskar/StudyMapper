import { Link, useLocation } from 'react-router-dom';
import {
  Play,
  Pause,
  SkipForward,
  ChevronDown,
  ChevronUp,
  X,
  Headphones,
} from 'lucide-react';
import { AUDIO_SPEEDS } from '../../core/audio/audioRecapEngine';
import { useAudioRecap } from './AudioRecapContext';
import './AudioRecapPlayer.css';

export default function PersistentMiniPlayer() {
  const location = useLocation();
  const {
    recap,
    currentIndex,
    currentSegment,
    isPlaying,
    isPaused,
    speed,
    miniExpanded,
    setMiniExpanded,
    miniDismissed,
    play,
    pause,
    seekSegment,
    setSpeed,
    dismissMiniPlayer,
  } = useAudioRecap();

  if (!recap || miniDismissed) return null;
  if (!isPlaying && !isPaused) return null;

  // On routes away from the active topic page, keep mini-player prominent
  const onSameTopicPage = recap.topicId && location.pathname === `/topic/${recap.topicId}`;
  const total = recap.segments?.length || 0;

  const cycleSpeed = () => {
    const idx = AUDIO_SPEEDS.indexOf(speed);
    const next = AUDIO_SPEEDS[(idx + 1) % AUDIO_SPEEDS.length];
    setSpeed(next);
  };

  return (
    <aside
      className={`ar-mini ${miniExpanded ? 'is-expanded' : 'is-collapsed'} ${
        onSameTopicPage ? 'is-same-route' : ''
      }`}
      aria-label="Audio recap mini-player"
      data-testid="persistent-mini-player"
    >
      <div className="ar-mini-top">
        <div className="ar-mini-id">
          <Headphones size={14} className="ar-mini-icon" aria-hidden="true" />
          <div className="ar-mini-titles">
            <Link
              to={recap.topicId ? `/topic/${recap.topicId}` : '/dashboard'}
              className="ar-mini-topic"
            >
              {recap.topicTitle || recap.title}
            </Link>
            <span className="ar-mini-meta tabular-nums">
              {currentSegment?.speaker || 'Host'} · {currentIndex + 1}/{total}
            </span>
          </div>
        </div>

        <div className="ar-mini-actions">
          <button
            type="button"
            className="ar-mini-btn"
            onClick={isPlaying ? pause : () => play()}
            aria-label={isPlaying ? 'Mini-player pause' : 'Mini-player play'}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          </button>

          <button
            type="button"
            className="ar-mini-btn"
            onClick={() => seekSegment(Math.min(total - 1, currentIndex + 1))}
            disabled={currentIndex >= total - 1}
            aria-label="Mini-player next segment"
          >
            <SkipForward size={14} />
          </button>

          <button
            type="button"
            className="ar-mini-speed tabular-nums"
            onClick={cycleSpeed}
            aria-label="Cycle playback speed"
          >
            {speed}x
          </button>

          <button
            type="button"
            className="ar-mini-btn"
            onClick={() => setMiniExpanded((prev) => !prev)}
            aria-label={miniExpanded ? 'Collapse mini-player' : 'Expand mini-player'}
          >
            {miniExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>

          <button
            type="button"
            className="ar-mini-btn"
            onClick={dismissMiniPlayer}
            aria-label="Close mini-player"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {miniExpanded && currentSegment && (
        <p className="ar-mini-line">{currentSegment.text}</p>
      )}
    </aside>
  );
}
