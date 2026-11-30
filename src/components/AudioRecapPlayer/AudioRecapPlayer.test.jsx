import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom';
import { AudioRecapProvider } from './AudioRecapContext';
import AudioRecapPlayer from './AudioRecapPlayer';
import PersistentMiniPlayer from './PersistentMiniPlayer';

const SAMPLE_RECAP = {
  id: 'recap-1',
  format: 'podcast',
  title: 'Deadlocks Deep Dive',
  chapters: [
    { sectionKey: 'intro', title: 'Intro' },
    { sectionKey: 'prevention', title: 'Prevention' },
  ],
  segments: [
    { id: 'seg-1', sectionKey: 'intro', speaker: 'Host', text: 'What causes a deadlock?' },
    { id: 'seg-2', sectionKey: 'intro', speaker: 'Expert', text: 'All four Coffman conditions must hold.' },
    { id: 'seg-3', sectionKey: 'prevention', speaker: 'Professor', text: 'Break circular wait using ordering.' },
  ],
};

describe('AudioRecapPlayer & PersistentMiniPlayer', () => {
  let spokenUtterances = [];
  let speechMock;

  beforeEach(() => {
    spokenUtterances = [];
    globalThis.SpeechSynthesisUtterance = class MockUtterance {
      constructor(text) {
        this.text = text;
        this.pitch = 1;
        this.rate = 1;
        this.voice = null;
        this.onend = null;
        this.onerror = null;
      }
    };

    speechMock = {
      paused: false,
      getVoices: vi.fn(() => [
        { name: 'Voice A', lang: 'en-US' },
        { name: 'Voice B', lang: 'en-GB' },
        { name: 'Voice C', lang: 'en-IN' },
      ]),
      speak: vi.fn((utt) => {
        spokenUtterances.push(utt);
      }),
      cancel: vi.fn(() => {
        speechMock.paused = false;
      }),
      pause: vi.fn(() => {
        speechMock.paused = true;
      }),
      resume: vi.fn(() => {
        speechMock.paused = false;
      }),
    };

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: speechMock,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('plays with distinct host pitches, seeks via transcript/chapters, adjusts speed, persists across routes, and cleans up on unmount', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/topic/t1']}>
        <AudioRecapProvider>
          <Routes>
            <Route
              path="/topic/t1"
              element={
                <div>
                  <Link to="/topic/t1/flashcards">Go Flashcards</Link>
                  <AudioRecapPlayer
                    topicId="t1"
                    topicTitle="Deadlocks"
                    format="podcast"
                    localRecap={SAMPLE_RECAP}
                  />
                </div>
              }
            />
            <Route
              path="/topic/t1/flashcards"
              element={<div data-testid="flashcards-route">Flashcards Route</div>}
            />
          </Routes>
          <PersistentMiniPlayer />
        </AudioRecapProvider>
      </MemoryRouter>
    );

    // Start playback on segment 0 (Host)
    fireEvent.click(screen.getByRole('button', { name: 'Play recap' }));
    expect(spokenUtterances).toHaveLength(1);
    const hostPitch = spokenUtterances[0].pitch;

    // Click transcript segment 1 (Expert) -> distinct pitch + active class
    fireEvent.click(screen.getByText('All four Coffman conditions must hold.'));
    expect(spokenUtterances).toHaveLength(2);
    expect(spokenUtterances[1].pitch).not.toBe(hostPitch);

    // Change speed to 1.5x while playing -> restarts current segment at higher rate
    fireEvent.click(screen.getByRole('button', { name: '1.5x' }));
    expect(spokenUtterances.at(-1).rate).toBeGreaterThan(1.3);

    // Jump to Prevention chapter -> jumps directly to segment 2 (Professor)
    fireEvent.click(screen.getByRole('button', { name: 'Prevention' }));
    expect(spokenUtterances.at(-1).text).toBe('Break circular wait using ordering.');

    // Navigate to another route while playing -> PersistentMiniPlayer remains visible and active
    fireEvent.click(screen.getByRole('link', { name: 'Go Flashcards' }));
    expect(screen.getByTestId('flashcards-route')).toBeInTheDocument();
    expect(screen.getByTestId('persistent-mini-player')).toBeInTheDocument();
    expect(screen.getByText('Break circular wait using ordering.')).toBeInTheDocument();

    // Pause and resume from mini-player
    fireEvent.click(screen.getByRole('button', { name: 'Mini-player pause' }));
    expect(speechMock.pause).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Mini-player play' }));
    expect(speechMock.resume).toHaveBeenCalled();

    // Unmount app -> cancels speech synthesis cleanly
    const cancelsBeforeUnmount = speechMock.cancel.mock.calls.length;
    unmount();
    expect(speechMock.cancel.mock.calls.length).toBeGreaterThan(cancelsBeforeUnmount);
  });
});
