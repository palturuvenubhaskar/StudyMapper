import { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import {
  MessageSquare,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Send,
  Flag,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  RotateCcw,
  BookOpen,
  Loader,
} from 'lucide-react';
import { db } from '../../data/db';
import { getAllSubjects, getLatestTopicContent } from '../../data/repository';
import {
  ROLEPLAY_PERSONAS,
  getRoleplayPersona,
  getRoleplayVoiceCapabilities,
  generateRoleplayReply,
  evaluateAndSaveRoleplayDebrief,
  getRoleplayHistory,
} from '../../core/roleplay/roleplayEngine';
import { useToast } from '../../components/ToastProvider/ToastProvider';
import './Roleplay.css';

export default function Roleplay() {
  const toast = useToast();
  const [voiceCaps] = useState(() => getRoleplayVoiceCapabilities());

  // Library sources & setup
  const [subjects, setSubjects] = useState([]);
  const [topics, setTopics] = useState([]);
  const [units, setUnits] = useState([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState('');
  const [customTopicTitle, setCustomTopicTitle] = useState('');
  const [personaId, setPersonaId] = useState('viva');
  const [customPersonaName, setCustomPersonaName] = useState('');
  const [notesContext, setNotesContext] = useState('');

  // Conversation state
  const [sessionActive, setSessionActive] = useState(false);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(voiceCaps.canSpeak);
  const [debriefResult, setDebriefResult] = useState(null);
  const [isDebriefing, setIsDebriefing] = useState(false);
  const [history, setHistory] = useState([]);

  const recognitionRef = useRef(null);

  const loadLibrary = useCallback(async () => {
    const [subs, allUnits, allTopics, pastSessions] = await Promise.all([
      getAllSubjects(),
      db.units.toArray(),
      db.topics.toArray(),
      getRoleplayHistory(),
    ]);
    setSubjects(subs || []);
    setUnits(allUnits || []);
    setTopics(allTopics || []);
    setHistory(pastSessions || []);

    if (subs?.length > 0 && !selectedSubjectId) {
      setSelectedSubjectId(subs[0].id);
    }
  }, [selectedSubjectId]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore cleanup stop
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const filteredTopics = topics.filter((topic) => {
    if (!selectedSubjectId) return true;
    const unit = units.find((u) => u.id === topic.unit_id);
    return unit?.subject_id === selectedSubjectId;
  });

  useEffect(() => {
    if (!selectedTopicId) {
      setNotesContext('');
      return;
    }
    let active = true;
    (async () => {
      const content = await getLatestTopicContent(selectedTopicId);
      if (active) {
        setNotesContext(content?.generated_json || '');
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedTopicId]);

  const activeTopicTitle =
    topics.find((t) => t.id === selectedTopicId)?.title ||
    customTopicTitle.trim() ||
    subjects.find((s) => s.id === selectedSubjectId)?.title ||
    'System Design & Core Concepts';

  const speakOutLoud = useCallback(
    (text, pitch = 1) => {
      if (!voiceCaps.canSpeak || !autoSpeak || !text) return;
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(text);
        utt.pitch = pitch;
        window.speechSynthesis.speak(utt);
      } catch {
        // Ignore unavailable or non-constructable speech polyfills
      }
    },
    [autoSpeak, voiceCaps.canSpeak]
  );

  const startSession = () => {
    const persona = getRoleplayPersona(personaId);
    const opener = persona.opener(activeTopicTitle);
    const firstMsg = {
      id: uuidv4(),
      role: 'assistant',
      speaker: customPersonaName.trim() || persona.characterName,
      text: opener,
    };
    setSessionActive(true);
    setDebriefResult(null);
    setMessages([firstMsg]);
    setInputText('');
    speakOutLoud(opener, persona.pitch);
  };

  const toggleVoiceInput = () => {
    if (!voiceCaps.canRecognize) {
      toast('Voice input unavailable in this browser — using text-only mode.', 'info');
      return;
    }

    if (isListening) {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    const recognition = new voiceCaps.SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setInputText(transcript.trim());
    };

    recognition.onerror = () => {
      setIsListening(false);
      toast('Microphone unavailable — continuing in text mode.', 'warning');
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  };

  const handleSendTurn = async (e) => {
    e?.preventDefault();
    const cleaned = inputText.trim();
    if (!cleaned || isReplying) return;

    const userMsg = { id: uuidv4(), role: 'user', speaker: 'You', text: cleaned };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInputText('');
    setIsReplying(true);

    try {
      const persona = getRoleplayPersona(personaId);
      const replyText = await generateRoleplayReply({
        personaId,
        customPersonaName,
        topicTitle: activeTopicTitle,
        notesContext,
        history: nextHistory,
        userMessage: cleaned,
        useAi: true,
      });

      const assistantMsg = {
        id: uuidv4(),
        role: 'assistant',
        speaker: customPersonaName.trim() || persona.characterName,
        text: replyText,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      speakOutLoud(replyText, persona.pitch);
    } finally {
      setIsReplying(false);
    }
  };

  const handleFinishDebrief = async () => {
    if (isDebriefing) return;
    setIsDebriefing(true);
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    try {
      const result = await evaluateAndSaveRoleplayDebrief({
        personaId,
        topicId: selectedTopicId || null,
        topicTitle: activeTopicTitle,
        notesContext,
        messages,
        useAi: true,
      });
      setDebriefResult(result.debrief);
      setHistory(await getRoleplayHistory());
      toast(`Session scored ${result.debrief.scorePct}%`, 'success');
    } finally {
      setIsDebriefing(false);
    }
  };

  const activePersona = getRoleplayPersona(personaId);

  return (
    <div className="rp-page">
      <header className="rp-head">
        <div>
          <span className="rp-eyebrow">Practice · Call &amp; Viva Simulator</span>
          <h1 className="rp-title">Oral Viva &amp; Roleplay Studio</h1>
          <p className="rp-subtitle">
            Rehearse concepts aloud or via chat with examiners, Feynman peers, case reviewers, and debate challengers.
          </p>
        </div>

        <div className="rp-mode-status">
          <span className={`rp-cap-badge ${voiceCaps.canRecognize ? 'is-voice' : 'is-text'}`}>
            {voiceCaps.canRecognize ? <Mic size={14} aria-hidden="true" /> : <MessageSquare size={14} aria-hidden="true" />}
            {voiceCaps.canRecognize ? 'Voice + Text ready' : 'Text-only mode active'}
          </span>

          {voiceCaps.canSpeak && (
            <button
              type="button"
              className={`btn btn-secondary btn-sm ${autoSpeak ? 'is-on' : ''}`}
              onClick={() => {
                if (autoSpeak) window.speechSynthesis?.cancel?.();
                setAutoSpeak((v) => !v);
              }}
            >
              {autoSpeak ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
              {autoSpeak ? 'Voice output on' : 'Voice output muted'}
            </button>
          )}
        </div>
      </header>

      <div className="rp-grid">
        <aside className="rp-setup card" aria-label="Scenario setup">
          <h2>1. Choose Persona &amp; Topic</h2>

          <div className="rp-personas" role="group" aria-label="Roleplay scenario persona">
            {ROLEPLAY_PERSONAS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`rp-persona-card ${personaId === p.id ? 'is-active' : ''}`}
                onClick={() => setPersonaId(p.id)}
                aria-pressed={personaId === p.id}
              >
                <div className="rp-persona-top">
                  <strong>{p.title}</strong>
                  <span className="rp-persona-char">{p.characterName}</span>
                </div>
                <small>{p.style}</small>
              </button>
            ))}
          </div>

          <div className="rp-field">
            <label htmlFor="rp-subject">Subject</label>
            <select
              id="rp-subject"
              className="input"
              value={selectedSubjectId}
              onChange={(e) => {
                setSelectedSubjectId(e.target.value);
                setSelectedTopicId('');
              }}
            >
              <option value="">Custom / Any topic</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.title}
                </option>
              ))}
            </select>
          </div>

          {filteredTopics.length > 0 && (
            <div className="rp-field">
              <label htmlFor="rp-topic">Topic notes (grounds follow-ups)</label>
              <select
                id="rp-topic"
                className="input"
                value={selectedTopicId}
                onChange={(e) => setSelectedTopicId(e.target.value)}
              >
                <option value="">All subject concepts / custom</option>
                {filteredTopics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!selectedTopicId && (
            <div className="rp-field">
              <label htmlFor="rp-custom-topic">Custom topic or thesis</label>
              <input
                id="rp-custom-topic"
                type="text"
                className="input"
                placeholder="e.g. CAP Theorem & Consensus"
                value={customTopicTitle}
                onChange={(e) => setCustomTopicTitle(e.target.value)}
              />
            </div>
          )}

          <div className="rp-field">
            <label htmlFor="rp-char-name">Custom character name (optional)</label>
            <input
              id="rp-char-name"
              type="text"
              className="input"
              placeholder={activePersona.characterName}
              value={customPersonaName}
              onChange={(e) => setCustomPersonaName(e.target.value)}
            />
          </div>

          <button type="button" className="btn btn-primary rp-start-btn" onClick={startSession}>
            <Sparkles size={15} aria-hidden="true" />
            {sessionActive ? 'Restart scenario' : 'Start oral session'}
          </button>

          {history.length > 0 && (
            <div className="rp-history">
              <h3>Past debriefs ({history.length})</h3>
              <ul>
                {history.slice(0, 4).map((item) => (
                  <li key={item.id}>
                    <span>{item.topic_title}</span>
                    <strong className="tabular-nums">{item.score_pct}%</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        <main className="rp-stage card">
          {!sessionActive ? (
            <div className="rp-idle">
              <MessageSquare size={28} aria-hidden="true" />
              <h2>Ready for {activePersona.title}</h2>
              <p>
                Partner: <strong>{customPersonaName.trim() || activePersona.characterName}</strong> ({activePersona.role}).
                Grounded on <strong>{activeTopicTitle}</strong>.
              </p>
              <button type="button" className="btn btn-primary" onClick={startSession}>
                Begin rehearsal
              </button>
            </div>
          ) : (
            <div className="rp-chat" data-testid="roleplay-chat-stage">
              <div className="rp-chat-head">
                <div>
                  <strong>{customPersonaName.trim() || activePersona.characterName}</strong>
                  <span> · {activePersona.title} on {activeTopicTitle}</span>
                </div>
                {!debriefResult && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleFinishDebrief}
                    disabled={isDebriefing || messages.length < 2}
                  >
                    {isDebriefing ? (
                      <Loader size={13} className="spin-icon" aria-hidden="true" />
                    ) : (
                      <Flag size={13} aria-hidden="true" />
                    )}
                    End &amp; get debrief
                  </button>
                )}
              </div>

              <div className="rp-messages">
                {messages.map((msg) => (
                  <div key={msg.id} className={`rp-msg is-${msg.role}`}>
                    <div className="rp-msg-meta">
                      <strong>{msg.speaker}</strong>
                      {msg.role === 'assistant' && voiceCaps.canSpeak && (
                        <button
                          type="button"
                          className="rp-speak-btn"
                          onClick={() => speakOutLoud(msg.text, activePersona.pitch)}
                          aria-label="Replay voice message"
                        >
                          <Volume2 size={13} />
                        </button>
                      )}
                    </div>
                    <p>{msg.text}</p>
                  </div>
                ))}
              </div>

              {debriefResult ? (
                <section className="rp-debrief" data-testid="roleplay-debrief">
                  <div className="rp-debrief-head">
                    <div>
                      <span>Performance Debrief</span>
                      <strong className="tabular-nums">{debriefResult.scorePct}%</strong>
                    </div>
                    <div className="rp-debrief-actions">
                      {selectedTopicId && (
                        <Link className="btn btn-secondary btn-sm" to={`/topic/${selectedTopicId}`}>
                          <BookOpen size={14} aria-hidden="true" />
                          Review topic notes
                        </Link>
                      )}
                      <button type="button" className="btn btn-primary btn-sm" onClick={startSession}>
                        <RotateCcw size={14} aria-hidden="true" />
                        Practice again
                      </button>
                    </div>
                  </div>
                  <p className="rp-debrief-summary">{debriefResult.summary}</p>

                  <div className="rp-debrief-cols">
                    <div className="rp-debrief-col is-good">
                      <h3>
                        <CheckCircle2 size={15} aria-hidden="true" />
                        Explained well
                      </h3>
                      <ul>
                        {(debriefResult.explainedWell || []).map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="rp-debrief-col is-gap">
                      <h3>
                        <AlertTriangle size={15} aria-hidden="true" />
                        Gaps to review
                      </h3>
                      <ul>
                        {(debriefResult.gapsToReview || []).map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>
              ) : (
                <form className="rp-composer" onSubmit={handleSendTurn}>
                  {voiceCaps.canRecognize && (
                    <button
                      type="button"
                      className={`btn btn-secondary ${isListening ? 'is-listening' : ''}`}
                      onClick={toggleVoiceInput}
                      aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                    >
                      {isListening ? <MicOff size={16} /> : <Mic size={16} />}
                    </button>
                  )}
                  <input
                    type="text"
                    className="input"
                    aria-label="Your spoken or typed response"
                    placeholder={isListening ? 'Listening… speak now' : 'Explain your answer here…'}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    disabled={isReplying}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!inputText.trim() || isReplying}
                    aria-label="Send response"
                  >
                    {isReplying ? <Loader size={16} className="spin-icon" /> : <Send size={16} />}
                  </button>
                </form>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
