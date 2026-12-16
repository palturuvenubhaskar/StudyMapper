import { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import {
  Mic,
  Square,
  Pause,
  Play,
  BookmarkPlus,
  Flag,
  MessageSquare,
  Send,
  Upload,
  FileText,
  BookOpen,
  Layers,
  AlertCircle,
  Loader,
  Trash2,
  Plus,
} from 'lucide-react';
import {
  getAllSubjects,
  getAllLiveLectures,
  saveLiveLecture,
  deleteLiveLecture,
} from '../../data/repository';
import {
  formatElapsed,
  getLiveCapabilities,
  buildTranscriptString,
  askAboutLiveLecture,
  convertLectureToNotesAndFlashcards,
} from '../../core/audio/liveLectureEngine';
import { useToast } from '../../components/ToastProvider/toastContext';
import './LiveLecture.css';

export default function LiveLecture() {
  const toast = useToast();

  const [capabilities] = useState(() => getLiveCapabilities());
  const [subjects, setSubjects] = useState([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [lectureTitle, setLectureTitle] = useState('Live Lecture Session');
  const [lectureId, setLectureId] = useState(() => uuidv4());

  // Recording state
  const [recordingStatus, setRecordingStatus] = useState('idle'); // 'idle' | 'recording' | 'paused' | 'stopped'
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [micError, setMicError] = useState(null);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [audioMime, setAudioMime] = useState('');

  // Transcript & Flagged moments
  const [segments, setSegments] = useState([]);
  const [interimText, setInterimText] = useState('');
  const [manualLine, setManualLine] = useState('');
  const [bookmarks, setBookmarks] = useState([]);
  const [bookmarkNote, setBookmarkNote] = useState('');

  // Mid-lecture Q&A drawer
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaMessages, setQaMessages] = useState([]);
  const [isAskingQa, setIsAskingQa] = useState(false);

  // Pipeline & History
  const [isConverting, setIsConverting] = useState(false);
  const [pipelineResult, setPipelineResult] = useState(null);
  const [savedLectures, setSavedLectures] = useState([]);

  // Hardware & timer refs
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const speechRecRef = useRef(null);
  const timerRef = useRef(null);
  const chunksRef = useRef([]);
  const elapsedRef = useRef(0);
  const statusRef = useRef('idle');

  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    statusRef.current = recordingStatus;
  }, [recordingStatus]);

  const loadInitialData = useCallback(async () => {
    try {
      const [subs, lectures] = await Promise.all([getAllSubjects(), getAllLiveLectures()]);
      setSubjects(subs || []);
      setSavedLectures(lectures || []);
      if (subs?.length > 0) {
        setSelectedSubjectId((curr) => curr || subs[0].id);
      }
    } catch (err) {
      console.error('Failed to load live lecture data:', err);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const cleanupMediaResources = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      speechRecRef.current?.stop?.();
    } catch {
      // Ignore already-stopped recognition errors
    }
    speechRecRef.current = null;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors during cleanup
      }
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupMediaResources();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [cleanupMediaResources, audioUrl]);

  const appendSegment = useCallback((text, isFlagged = false) => {
    const cleaned = String(text || '').trim();
    if (!cleaned) return null;
    const seg = {
      id: uuidv4(),
      seconds: elapsedRef.current,
      timeLabel: formatElapsed(elapsedRef.current),
      text: cleaned,
      flagged: isFlagged,
    };
    setSegments((prev) => [...prev, seg]);
    return seg;
  }, []);

  const handleStartRecording = async () => {
    setMicError(null);
    setPipelineResult(null);

    if (!capabilities.canRecordAudio) {
      setMicError(
        'Audio recording (MediaRecorder / getUserMedia) is unavailable in this browser. Upload a lecture audio/transcript file or type notes below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        if (chunksRef.current.length > 0) {
          const blob = new Blob(chunksRef.current, { type: mime });
          setAudioBlob(blob);
          setAudioMime(mime);
          setAudioUrl((prevUrl) => {
            if (prevUrl) URL.revokeObjectURL(prevUrl);
            return URL.createObjectURL(blob);
          });
        }
      };

      recorder.start(1000);

      // Start live SpeechRecognition when supported
      if (capabilities.SpeechRecognitionCtor) {
        const recognition = new capabilities.SpeechRecognitionCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event) => {
          let nextInterim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            if (res.isFinal) {
              appendSegment(res[0].transcript);
            } else {
              nextInterim += res[0].transcript;
            }
          }
          setInterimText(nextInterim.trim());
        };

        recognition.onerror = (event) => {
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            setMicError('Microphone speech recognition permission was blocked.');
          }
        };

        recognition.onend = () => {
          if (statusRef.current === 'recording' && speechRecRef.current === recognition) {
            try {
              recognition.start();
            } catch {
              // Ignore browser restart throttling
            }
          }
        };

        speechRecRef.current = recognition;
        try {
          recognition.start();
        } catch {
          // Ignore duplicate start
        }
      }

      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);

      setRecordingStatus('recording');
      toast('Recording started.', 'success');
    } catch (err) {
      cleanupMediaResources();
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setMicError(
          'Microphone permission was denied. Enable mic access in your browser settings or upload a transcript/audio file.'
        );
      } else if (err?.name === 'NotFoundError') {
        setMicError('No microphone device was detected. Connect a mic or upload an audio/transcript file.');
      } else {
        setMicError(err?.message || 'Could not start microphone recording.');
      }
    }
  };

  const handlePauseResume = () => {
    if (recordingStatus === 'recording') {
      mediaRecorderRef.current?.pause?.();
      try {
        speechRecRef.current?.stop?.();
      } catch {
        // ignore
      }
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecordingStatus('paused');
    } else if (recordingStatus === 'paused') {
      mediaRecorderRef.current?.resume?.();
      try {
        speechRecRef.current?.start?.();
      } catch {
        // ignore
      }
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
      setRecordingStatus('recording');
    }
  };

  const handleStopRecording = async () => {
    if (interimText.trim()) {
      appendSegment(interimText);
      setInterimText('');
    }
    setRecordingStatus('stopped');
    cleanupMediaResources();

    const transcriptText = buildTranscriptString(segments);
    if (transcriptText || chunksRef.current.length > 0) {
      const saved = await saveLiveLecture({
        id: lectureId,
        subject_id: selectedSubjectId || null,
        title: lectureTitle.trim() || 'Live Lecture',
        transcript: transcriptText,
        segments,
        bookmarks,
        duration_seconds: elapsedSeconds,
        audio_mime: audioMime,
      });
      setSavedLectures((prev) => [saved, ...prev.filter((l) => l.id !== saved.id)]);
      toast('Lecture saved locally. Convert it to notes & flashcards anytime.', 'success');
    }
  };

  const handleFlagImportant = () => {
    const lastSeg = segments[segments.length - 1];
    const flag = {
      id: uuidv4(),
      seconds: elapsedSeconds,
      timeLabel: formatElapsed(elapsedSeconds),
      excerpt: lastSeg?.text || 'Flagged lecture moment',
      note: bookmarkNote.trim() || lastSeg?.text || 'Important concept',
    };
    setBookmarks((prev) => [...prev, flag]);
    if (lastSeg) {
      setSegments((prev) =>
        prev.map((s) => (s.id === lastSeg.id ? { ...s, flagged: true } : s))
      );
    }
    setBookmarkNote('');
    toast(`Flagged moment at ${flag.timeLabel}.`, 'info');
  };

  const handleAddManualLine = (e) => {
    e?.preventDefault();
    if (!manualLine.trim()) return;
    appendSegment(manualLine);
    setManualLine('');
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMicError(null);

    if (/\.txt$|\.md$/i.test(file.name) || file.type.startsWith('text/')) {
      const content = await file.text();
      const lines = content
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const nextSegs = lines.map((line, idx) => ({
        id: uuidv4(),
        seconds: idx * 15,
        timeLabel: formatElapsed(idx * 15),
        text: line,
        flagged: false,
      }));
      setSegments((prev) => [...prev, ...nextSegs]);
      if (lectureTitle === 'Live Lecture Session') {
        setLectureTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      toast(`Imported ${nextSegs.length} transcript lines from ${file.name}.`, 'success');
    } else if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|webm|ogg)$/i.test(file.name)) {
      setAudioBlob(file);
      setAudioMime(file.type || 'audio/mpeg');
      setAudioUrl((prevUrl) => {
        if (prevUrl) URL.revokeObjectURL(prevUrl);
        return URL.createObjectURL(file);
      });
      if (lectureTitle === 'Live Lecture Session') {
        setLectureTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      toast(`Loaded audio file "${file.name}". Add or paste transcript highlights to summarize.`, 'info');
    } else {
      toast('Upload a .txt/.md transcript or an audio file (.mp3, .wav, .webm).', 'warning');
    }
    e.target.value = '';
  };

  const handleAskLiveQuestion = async (e) => {
    e?.preventDefault();
    const q = qaQuestion.trim();
    if (!q || isAskingQa) return;

    setQaMessages((prev) => [...prev, { id: uuidv4(), role: 'user', text: q }]);
    setQaQuestion('');
    setIsAskingQa(true);
    try {
      const answer = await askAboutLiveLecture({
        question: q,
        segments,
        lectureTitle,
        useAi: true,
      });
      setQaMessages((prev) => [...prev, { id: uuidv4(), role: 'assistant', text: answer }]);
    } finally {
      setIsAskingQa(false);
    }
  };

  const handleConvertToNotes = async () => {
    setIsConverting(true);
    try {
      const result = await convertLectureToNotesAndFlashcards({
        lectureId,
        subjectId: selectedSubjectId || null,
        title: lectureTitle,
        transcript: buildTranscriptString(segments),
        segments,
        bookmarks,
        durationSeconds: elapsedSeconds,
        audioBlob,
        audioMime,
        useAi: true,
      });
      setPipelineResult(result);
      await loadInitialData();
      toast('Created structured Topic Notes & Flashcards!', 'success');
    } catch (err) {
      console.error(err);
      toast(err.message || 'Could not convert lecture to notes.', 'error');
    } finally {
      setIsConverting(false);
    }
  };

  const handleLoadPastLecture = (item) => {
    cleanupMediaResources();
    setRecordingStatus('stopped');
    setLectureId(item.id);
    setLectureTitle(item.title);
    setSelectedSubjectId(item.subject_id || '');
    setSegments(item.segments || []);
    setBookmarks(item.bookmarks || []);
    setElapsedSeconds(item.duration_seconds || 0);
    setPipelineResult(
      item.topic_id
        ? { topicId: item.topic_id, subjectId: item.subject_id, cardCount: 0 }
        : null
    );
    if (item.audio_blob) {
      setAudioBlob(item.audio_blob);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(item.audio_blob);
      });
    } else {
      setAudioBlob(null);
      setAudioUrl('');
    }
  };

  const handleDeleteLecture = async (id) => {
    await deleteLiveLecture(id);
    setSavedLectures((prev) => prev.filter((item) => item.id !== id));
    toast('Deleted lecture recording.', 'info');
  };

  return (
    <div className="ll-page">
      <header className="ll-head">
        <div>
          <span className="ll-eyebrow">Live Classroom Studio</span>
          <h1 className="ll-title">Live Lecture Recorder</h1>
          <p className="ll-subtitle">
            Record lectures, capture live speech transcripts, flag key moments, ask Buddy mid-class,
            and convert sessions directly into Topic Notes and Flashcards.
          </p>
        </div>

        <div className="ll-meta-controls">
          <input
            type="text"
            className="input ll-title-input"
            aria-label="Lecture title"
            placeholder="Lecture title (e.g. Week 5 · Deadlocks)"
            value={lectureTitle}
            onChange={(e) => setLectureTitle(e.target.value)}
          />
          <select
            className="input ll-subject-select"
            aria-label="Target subject"
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
          >
            <option value="">Auto: Live Lectures</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.title}
              </option>
            ))}
          </select>
        </div>
      </header>

      {micError && (
        <div className="ll-alert" role="alert">
          <AlertCircle size={17} aria-hidden="true" />
          <span>{micError}</span>
        </div>
      )}

      {!capabilities.canTranscribeLive && (
        <div className="ll-notice" role="status">
          <AlertCircle size={16} aria-hidden="true" />
          <span>
            Live Web Speech transcription is unavailable in this browser; audio recording still
            works and you can type lines or upload a transcript file below.
          </span>
        </div>
      )}

      <section className="ll-toolbar card" aria-label="Recording controls">
        <div className="ll-transport">
          {recordingStatus === 'idle' || recordingStatus === 'stopped' ? (
            <button
              type="button"
              className="btn btn-primary ll-record-btn"
              onClick={handleStartRecording}
            >
              <Mic size={16} aria-hidden="true" />
              Start recording
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePauseResume}
              >
                {recordingStatus === 'paused' ? (
                  <>
                    <Play size={15} aria-hidden="true" />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause size={15} aria-hidden="true" />
                    Pause
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn ll-stop-btn"
                onClick={handleStopRecording}
              >
                <Square size={15} aria-hidden="true" />
                Stop
              </button>
            </>
          )}

          <span className={`ll-timer tabular-nums ${recordingStatus === 'recording' ? 'is-live' : ''}`}>
            {recordingStatus === 'recording' && <span className="ll-live-dot" aria-hidden="true" />}
            {formatElapsed(elapsedSeconds)}
          </span>
        </div>

        <div className="ll-actions-right">
          <div className="ll-flag-group">
            <input
              type="text"
              className="input ll-flag-input"
              aria-label="Bookmark note"
              placeholder="Flag note (optional)"
              value={bookmarkNote}
              onChange={(e) => setBookmarkNote(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleFlagImportant}
            >
              <BookmarkPlus size={15} aria-hidden="true" />
              Flag important
            </button>
          </div>

          <label className="btn btn-secondary ll-upload-btn">
            <Upload size={15} aria-hidden="true" />
            <span>Upload audio / transcript</span>
            <input
              type="file"
              accept=".txt,.md,text/*,audio/*"
              onChange={handleFileUpload}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      </section>

      {audioUrl && (
        <div className="ll-audio-preview card">
          <span className="ll-audio-label">Captured lecture audio</span>
          <audio controls src={audioUrl} className="ll-audio-el" />
        </div>
      )}

      <div className="ll-grid">
        <section className="ll-transcript-panel card" aria-label="Live transcript">
          <div className="ll-panel-head">
            <h2>
              <FileText size={16} aria-hidden="true" />
              Real-time transcript
            </h2>
            <span className="ll-count-badge tabular-nums">
              {segments.length} {segments.length === 1 ? 'segment' : 'segments'}
            </span>
          </div>

          <form className="ll-manual-form" onSubmit={handleAddManualLine}>
            <input
              type="text"
              className="input"
              aria-label="Add transcript line manually"
              placeholder="Add or type a lecture note / quote directly..."
              value={manualLine}
              onChange={(e) => setManualLine(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary" disabled={!manualLine.trim()}>
              <Plus size={15} aria-hidden="true" />
              Add line
            </button>
          </form>

          <div className="ll-stream" data-testid="lecture-transcript-stream">
            {segments.length === 0 && !interimText ? (
              <p className="ll-empty">
                Start recording, upload a transcript, or type lecture key points above.
              </p>
            ) : (
              segments.map((seg) => (
                <div
                  key={seg.id}
                  className={`ll-segment ${seg.flagged ? 'is-flagged' : ''}`}
                >
                  <span className="ll-seg-time tabular-nums">{seg.timeLabel}</span>
                  <span className="ll-seg-text">{seg.text}</span>
                  {seg.flagged && (
                    <span className="ll-seg-flag">
                      <Flag size={11} aria-hidden="true" />
                      Important
                    </span>
                  )}
                </div>
              ))
            )}
            {interimText && (
              <div className="ll-segment is-interim">
                <span className="ll-seg-time tabular-nums">Live</span>
                <span className="ll-seg-text">{interimText}</span>
              </div>
            )}
          </div>

          {bookmarks.length > 0 && (
            <div className="ll-bookmarks">
              <h3>Flagged moments ({bookmarks.length})</h3>
              <ul>
                {bookmarks.map((bm) => (
                  <li key={bm.id}>
                    <strong className="tabular-nums">{bm.timeLabel}</strong>
                    <span>{bm.note}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="ll-pipeline-bar">
            <button
              type="button"
              className="btn btn-primary ll-convert-btn"
              onClick={handleConvertToNotes}
              disabled={isConverting || (segments.length === 0 && !audioBlob)}
            >
              {isConverting ? (
                <Loader size={15} className="spin-icon" aria-hidden="true" />
              ) : (
                <BookOpen size={15} aria-hidden="true" />
              )}
              Turn into Topic Notes &amp; Flashcards
            </button>
          </div>

          {pipelineResult && (
            <div className="ll-pipeline-success" data-testid="lecture-pipeline-result">
              <span>
                Saved to Topic Notes
                {pipelineResult.cardCount > 0 ? ` · ${pipelineResult.cardCount} flashcards generated` : ''}.
              </span>
              <div className="ll-pipeline-links">
                <Link className="btn btn-primary btn-sm" to={`/topic/${pipelineResult.topicId}`}>
                  <BookOpen size={14} aria-hidden="true" />
                  Open Topic Notes
                </Link>
                {pipelineResult.cardCount > 0 && (
                  <Link
                    className="btn btn-secondary btn-sm"
                    to={`/topic/${pipelineResult.topicId}/flashcards`}
                  >
                    <Layers size={14} aria-hidden="true" />
                    Study Flashcards
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>

        <aside className="ll-side">
          <section className="ll-qa-drawer card" aria-label="Ask Buddy about what was just said">
            <div className="ll-panel-head">
              <h2>
                <MessageSquare size={16} aria-hidden="true" />
                Ask Buddy what was just said
              </h2>
              <span className="ll-count-badge">Rolling buffer</span>
            </div>

            <div className="ll-qa-messages" data-testid="lecture-qa-messages">
              {qaMessages.length === 0 ? (
                <p className="ll-empty">
                  Confused by an explanation? Ask about the last few minutes without interrupting.
                </p>
              ) : (
                qaMessages.map((msg) => (
                  <div key={msg.id} className={`ll-qa-msg is-${msg.role}`}>
                    <strong>{msg.role === 'user' ? 'You' : 'Buddy'}</strong>
                    <p>{msg.text}</p>
                  </div>
                ))
              )}
            </div>

            <form className="ll-qa-form" onSubmit={handleAskLiveQuestion}>
              <input
                type="text"
                className="input"
                aria-label="Ask Buddy about recent lecture"
                placeholder="e.g. Why did the professor break circular wait?"
                value={qaQuestion}
                onChange={(e) => setQaQuestion(e.target.value)}
                disabled={isAskingQa}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!qaQuestion.trim() || isAskingQa}
                aria-label="Send live question"
              >
                {isAskingQa ? <Loader size={15} className="spin-icon" /> : <Send size={15} />}
              </button>
            </form>
          </section>

          <section className="ll-history card" aria-label="Saved lecture recordings">
            <div className="ll-panel-head">
              <h2>Saved lectures</h2>
              <span className="ll-count-badge tabular-nums">{savedLectures.length}</span>
            </div>

            {savedLectures.length === 0 ? (
              <p className="ll-empty">Recorded lectures appear here automatically when stopped.</p>
            ) : (
              <ul className="ll-history-list">
                {savedLectures.map((item) => (
                  <li key={item.id} className="ll-history-item">
                    <button
                      type="button"
                      className="ll-history-open"
                      onClick={() => handleLoadPastLecture(item)}
                    >
                      <strong>{item.title}</strong>
                      <small className="tabular-nums">
                        {formatElapsed(item.duration_seconds)} · {item.segments?.length || 0} segments
                      </small>
                    </button>
                    <button
                      type="button"
                      className="ll-history-del"
                      onClick={() => handleDeleteLecture(item.id)}
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
