import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { extractSyllabusFromText, extractSyllabusFromImage, formatAIError } from '../../core/api/aiService';
import { ingestExternalUrl } from '../../core/api/ingestService';
import { extractSourceFromFile } from '../../core/ocr/fileParserService';
import { saveSyllabus, saveSubjectSource } from '../../data/repository';
import { useToast } from '../../components/ToastProvider/toastContext';
import GeneratingState from '../../components/GeneratingState/GeneratingState';
import GenerationError from '../../components/GenerationError/GenerationError';
import { v4 as uuidv4 } from 'uuid';
import {
  Upload,
  Type,
  ArrowLeft,
  Loader,
  Plus,
  Trash2,
  Check,
  FileText,
  Play,
  Globe,
  ClipboardPaste,
} from 'lucide-react';
import './CreateSubject.css';

const INGEST_TABS = [
  { id: 'files', label: 'Files', hint: 'PDF, PPTX, DOCX, Images', icon: Upload },
  { id: 'youtube', label: 'YouTube Link', hint: 'Video captions / lecture', icon: Play },
  { id: 'web', label: 'Web URL', hint: 'Docs or article link', icon: Globe },
  { id: 'text', label: 'Paste Text', hint: 'Syllabus or notes text', icon: ClipboardPaste },
];

export default function CreateSubject() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const initialTabParam = searchParams.get('tab');
  const validInitialTab = INGEST_TABS.some((t) => t.id === initialTabParam)
    ? initialTabParam
    : 'files';

  // Steps: 'choose' | 'ocr_processing' | 'manual_input' | 'review'
  const [step, setStep] = useState('choose');
  const [activeTab, setActiveTab] = useState(validInitialTab);
  const [ocrProgress] = useState(0);
  const [aiProcessing, setAiProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('Parsing your syllabus');
  const [isDragOver, setIsDragOver] = useState(false);

  // Extracted/manual data
  const [subjectTitle, setSubjectTitle] = useState('');
  const [units, setUnits] = useState([]); // [{ id, title, topics: [{ id, title }] }]

  // Upload failure + last retry action
  const [uploadError, setUploadError] = useState(null);
  const [lastFile, setLastFile] = useState(null);
  const [pendingSource, setPendingSource] = useState(null);

  // YouTube / Web / Paste inputs
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [webUrl, setWebUrl] = useState('');
  const [pastedTitle, setPastedTitle] = useState('');
  const [pastedText, setPastedText] = useState('');

  // Manual input state
  const [manualSubject, setManualSubject] = useState('');

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && INGEST_TABS.some((item) => item.id === t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  const runSyllabusExtractionFromText = async (fullText, { titleHint = '', sourcePayload = null } = {}) => {
    if (!fullText || !String(fullText).trim()) {
      setUploadError('No readable text could be extracted from that source. If it is a scanned PDF, try a clearer copy or paste the text.');
      setStep('choose');
      return;
    }

    let partialUnits = [];
    setPendingSource(sourcePayload);
    setSubjectTitle(titleHint || 'New Subject...');
    setUnits([]);
    setStep('review');
    setAiProcessing(true);
    setProcessingLabel('Parsing your syllabus');

    try {
      let currentUnits = [];
      const result = await extractSyllabusFromText(fullText, (partial) => {
        if (partial.subject && partial.subject !== 'Parsing Subject...' && partial.subject !== 'Parsing...') {
          setSubjectTitle(partial.subject);
        }
        if (partial.units) {
          const newUnits = partial.units.map((pu, i) => {
            const existingUnit = currentUnits[i];
            const unitId = existingUnit ? existingUnit.id : uuidv4();
            const newTopics = (pu.topics || []).map((pt, j) => {
              const existingTopic = existingUnit && existingUnit.topics[j];
              return {
                id: existingTopic ? existingTopic.id : uuidv4(),
                title: typeof pt === 'string' ? pt : (pt.title || ''),
                prereq_titles: pt.prereq_titles || [],
              };
            });
            return { id: unitId, title: pu.title || `Unit ${i + 1}`, topics: newTopics };
          });
          currentUnits = newUnits;
          partialUnits = newUnits;
          setUnits(newUnits);
        }
      });

      if (result?.subject && result.subject !== 'Parsing Subject...' && result.subject !== 'Parsing...') {
        setSubjectTitle(result.subject);
      }
      if (result?.units && result.units.length > 0) {
        const finalUnits = result.units.map((pu, i) => {
          const existingUnit = currentUnits[i];
          return {
            id: existingUnit ? existingUnit.id : uuidv4(),
            title: pu.title || `Unit ${i + 1}`,
            topics: (pu.topics || []).map((pt, j) => {
              const existingTopic = existingUnit && existingUnit.topics[j];
              return {
                id: existingTopic ? existingTopic.id : uuidv4(),
                title: typeof pt === 'string' ? pt : (pt.title || ''),
                prereq_titles: pt.prereq_titles || [],
              };
            }),
          };
        });
        partialUnits = finalUnits;
        setUnits(finalUnits);
      } else if (partialUnits.length === 0) {
        setUploadError('The AI could not find any units or topics in that document. Make sure the file contains readable syllabus or study text.');
        setStep('choose');
      }
    } catch (err) {
      console.error(err);
      setUploadError(formatAIError(err, 'Failed while structuring topics with AI.'));
      setStep(partialUnits.length > 0 ? 'review' : 'choose');
    } finally {
      setAiProcessing(false);
    }
  };

  // ---- FILE UPLOAD ----
  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    processFile(file);
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) processFile(file);
  };

  const processFile = async (file) => {
    if (!file) return;
    setLastFile(file);
    setUploadError(null);

    try {
      setStep('ocr_processing');
      setAiProcessing(true);
      setProcessingLabel(`Reading ${file.name}`);

      if (file.type.startsWith('image/')) {
        let result = null;
        let visionError = null;
        try {
          setProcessingLabel(`Analyzing ${file.name} with Vision AI`);
          const base64Image = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => resolve(reader.result);
            reader.onerror = (error) => reject(error);
          });
          result = await extractSyllabusFromImage(base64Image);
        } catch (visionErr) {
          visionError = visionErr;
          console.warn('Cloud vision failed, falling back to local OCR:', visionErr);
        }

        if (!result || !result.units || result.units.length === 0) {
          let localErrMsg = '';
          try {
            setProcessingLabel(`Running local OCR on ${file.name}`);
            const localExtraction = await extractSourceFromFile(file, {
              onProgress: (_pct, label) => {
                if (label) setProcessingLabel(label);
              },
            });
            const localText = localExtraction?.fullText?.trim() || '';
            if (localText.length >= 20) {
              await runSyllabusExtractionFromText(localText, {
                sourcePayload: { file, pages: localExtraction.pages },
              });
              return;
            }
          } catch (localErr) {
            localErrMsg = localErr?.message || '';
            console.warn('Local image OCR fallback also failed:', localErr);
          }

          const reason = visionError
            ? `Vision AI failed (${formatAIError(visionError)})${localErrMsg ? ` and local OCR failed (${localErrMsg})` : ' and local OCR found too little text'}.`
            : 'The AI could not read a syllabus structure from that image. Try a clearer image or type it manually.';
          setUploadError(reason);
          setStep('choose');
          return;
        }

        setSubjectTitle(result.subject || 'New Subject');
        const imageText = [
          result.subject,
          ...(result.units || []).map(
            (u) => `${u.title}: ${(u.topics || []).map((t) => (typeof t === 'string' ? t : t.title)).join(', ')}`,
          ),
        ]
          .filter(Boolean)
          .join('\n');
        setPendingSource({ file, pages: [{ page: 1, text: imageText }] });
        setUnits(
          result.units.map((u, i) => ({
            id: uuidv4(),
            title: u.title || `Unit ${i + 1}`,
            topics: (u.topics || []).map((t) =>
              typeof t === 'string'
                ? { id: uuidv4(), title: t, prereq_titles: [] }
                : { id: uuidv4(), title: t.title || 'Untitled Topic', prereq_titles: t.prereq_titles || [] },
            ),
          })),
        );
        setStep('review');
      } else {
        const { fullText, pages } = await extractSourceFromFile(file, {
          onProgress: (_pct, label) => {
            if (label) setProcessingLabel(label);
          },
        });
        if (!fullText || fullText.trim().length < 10) {
          throw new Error(
            'No readable text could be found in this file. If it is a scanned or image-only PDF, the text could not be recognized.',
          );
        }
        await runSyllabusExtractionFromText(fullText, {
          sourcePayload: { file, pages },
        });
      }
    } catch (err) {
      console.error(err);
      setUploadError(formatAIError(err, 'Failed to process the uploaded file.'));
      setStep('choose');
    } finally {
      setAiProcessing(false);
    }
  };

  // ---- YOUTUBE / WEB URL INGESTION ----
  const handleIngestUrlSubmit = async (e, kind) => {
    e.preventDefault();
    const targetUrl = (kind === 'youtube' ? youtubeUrl : webUrl).trim();
    if (!targetUrl) {
      toast(`Please enter a ${kind === 'youtube' ? 'YouTube video' : 'website'} URL.`, 'error');
      return;
    }

    setLastFile(null);
    setUploadError(null);
    setStep('ocr_processing');
    setAiProcessing(true);
    setProcessingLabel(
      kind === 'youtube' ? 'Fetching YouTube transcript' : 'Extracting readable article text',
    );

    try {
      const data = await ingestExternalUrl(targetUrl);
      const safeFileName = `${(data.title || (kind === 'youtube' ? 'YouTube Transcript' : 'Web Article')).slice(0, 60)}.txt`;
      const blob = new Blob([data.fullText], { type: 'text/plain' });

      await runSyllabusExtractionFromText(data.fullText, {
        titleHint: data.title || '',
        sourcePayload: {
          file: blob,
          fileName: safeFileName,
          mimeType: 'text/plain',
          pages: data.pages || [{ page: 1, text: data.fullText }],
        },
      });
    } catch (err) {
      console.error(err);
      setUploadError(formatAIError(err, 'Could not ingest this URL.'));
      setStep('choose');
      setAiProcessing(false);
    }
  };

  // ---- PASTE TEXT INGESTION ----
  const handlePasteTextSubmit = async (e) => {
    e.preventDefault();
    const clean = pastedText.trim();
    if (clean.length < 20) {
      toast('Paste at least a short syllabus or paragraph of study notes.', 'error');
      return;
    }

    setLastFile(null);
    setUploadError(null);
    const label = pastedTitle.trim() || 'Pasted Study Material';
    const blob = new Blob([clean], { type: 'text/plain' });

    await runSyllabusExtractionFromText(clean, {
      titleHint: pastedTitle.trim() || '',
      sourcePayload: {
        file: blob,
        fileName: `${label}.txt`,
        mimeType: 'text/plain',
        pages: [{ page: 1, text: clean }],
      },
    });
  };

  // ---- MANUAL INPUT ----
  const startManualInput = () => {
    setStep('manual_input');
  };

  const handleManualNext = () => {
    if (!manualSubject.trim()) {
      toast('Please enter a subject name.', 'error');
      return;
    }
    setSubjectTitle(manualSubject.trim());
    setUnits([{ id: uuidv4(), title: 'Unit 1', topics: [] }]);
    setStep('review');
  };

  // ---- REVIEW EDITING ----
  const addUnit = () => {
    setUnits([...units, { id: uuidv4(), title: `Unit ${units.length + 1}`, topics: [] }]);
  };

  const updateUnitTitle = (unitId, newTitle) => {
    setUnits(units.map(u => u.id === unitId ? { ...u, title: newTitle } : u));
  };

  const deleteUnit = (unitId) => {
    setUnits(units.filter(u => u.id !== unitId));
  };

  const addTopic = (unitId) => {
    setUnits(units.map(u => u.id === unitId ? {
      ...u,
      topics: [...u.topics, { id: uuidv4(), title: '', prereq_titles: [] }],
    } : u));
  };

  const updateTopicTitle = (unitId, topicId, newTitle) => {
    setUnits(units.map(u => u.id === unitId ? {
      ...u,
      topics: u.topics.map(t => t.id === topicId ? { ...t, title: newTitle } : t),
    } : u));
  };

  const deleteTopic = (unitId, topicId) => {
    setUnits(units.map(u => u.id === unitId ? {
      ...u,
      topics: u.topics.filter(t => t.id !== topicId),
    } : u));
  };

  const moveUnit = (index, direction) => {
    const newUnits = [...units];
    const target = index + direction;
    if (target < 0 || target >= newUnits.length) return;
    [newUnits[index], newUnits[target]] = [newUnits[target], newUnits[index]];
    setUnits(newUnits);
  };

  const moveTopic = (unitId, topicIndex, direction) => {
    setUnits(units.map(u => {
      if (u.id !== unitId) return u;
      const newTopics = [...u.topics];
      const target = topicIndex + direction;
      if (target < 0 || target >= newTopics.length) return u;
      [newTopics[topicIndex], newTopics[target]] = [newTopics[target], newTopics[topicIndex]];
      return { ...u, topics: newTopics };
    }));
  };

  // ---- SAVE ----
  const handleSave = async () => {
    if (!subjectTitle.trim()) {
      toast('Subject name cannot be empty.', 'error');
      return;
    }
    // Filter out empty topics
    const cleanUnits = units.filter(u => u.title.trim());
    if (cleanUnits.length === 0) {
      toast('Add at least one unit.', 'error');
      return;
    }

    const subjectId = uuidv4();
    const subject = {
      id: subjectId,
      title: subjectTitle.trim(),
      created_at: new Date().toISOString(),
      progress_percentage: 0,
    };

    const dbUnits = cleanUnits.map((u, i) => ({
      id: u.id,
      subject_id: subjectId,
      title: u.title.trim(),
      order_index: i,
    }));

    const dbTopics = [];
    cleanUnits.forEach(u => {
      u.topics.filter(t => t.title.trim()).forEach((t, j) => {
        dbTopics.push({
          id: t.id,
          unit_id: u.id,
          title: t.title.trim(),
          order_index: j,
          has_content: 0,
          prereq_titles: t.prereq_titles || [],
        });
      });
    });

    // Post-Processing Linker: Resolve prereq_titles to actual topic IDs
    dbTopics.forEach(topic => {
      topic.prerequisite_topic_ids = [];
      if (topic.prereq_titles && topic.prereq_titles.length > 0) {
        topic.prereq_titles.forEach(prereqTitle => {
          const match = dbTopics.find(t => t.title.toLowerCase().includes(prereqTitle.toLowerCase()) || prereqTitle.toLowerCase().includes(t.title.toLowerCase()));
          if (match && match.id !== topic.id) {
            topic.prerequisite_topic_ids.push(match.id);
          }
        });
      }
      delete topic.prereq_titles; // Cleanup temporary field
    });

    try {
      await saveSyllabus(subject, dbUnits, dbTopics);
      if (pendingSource?.file) {
        await saveSubjectSource(subjectId, pendingSource);
      }
      toast('Subject saved!', 'success');
      navigate('/dashboard');
    } catch (err) {
      console.error(err);
      toast('Failed to save subject.', 'error');
    }
  };

  // ---- RENDERS ----
  if (step === 'choose') {
    return (
      <div className="create-page">
        <div className="create-hero">
          <h1>Create a New Subject</h1>
          <p>Upload PDFs or PPTX slides, import a YouTube lecture or web article, paste text, or build manually.</p>
        </div>

        {uploadError && (
          <GenerationError
            title="Couldn't read that source"
            message={uploadError}
            onRetry={lastFile ? () => processFile(lastFile) : undefined}
            retrying={aiProcessing}
            className="create-upload-error"
          />
        )}

        <div className="create-ingest-card glass-card">
          <div className="create-ingest-tabs" role="tablist" aria-label="Import source type">
            {INGEST_TABS.map((tab) => {
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  className={`create-ingest-tab ${activeTab === tab.id ? 'is-active' : ''}`}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setUploadError(null);
                  }}
                >
                  <TabIcon size={15} aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'files' && (
            <label
              className={`create-dropzone ${isDragOver ? 'is-drag-over' : ''}`}
              htmlFor="file-upload"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleFileDrop}
            >
              <Upload size={34} aria-hidden="true" />
              <h3>Drag &amp; drop a file, or click to browse</h3>
              <p>Supports PDF, PPTX slides, DOCX, TXT/MD, and Syllabus Images</p>
              <input
                type="file"
                id="file-upload"
                accept=".pdf,.pptx,.docx,.doc,.txt,.md,image/*"
                hidden
                onChange={handleFileUpload}
              />
            </label>
          )}

          {activeTab === 'youtube' && (
            <form className="create-url-form" onSubmit={(e) => handleIngestUrlSubmit(e, 'youtube')}>
              <label htmlFor="youtube-url-input">YouTube Video URL</label>
              <div className="create-url-row">
                <input
                  id="youtube-url-input"
                  type="url"
                  className="input"
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                />
                <button type="submit" className="btn btn-primary" disabled={aiProcessing}>
                  <Play size={16} aria-hidden="true" />
                  <span>Import Transcript</span>
                </button>
              </div>
              <p className="create-ingest-note">
                Extracts video captions/subtitles cleanly and stores the timestamped transcript in your subject workspace.
              </p>
            </form>
          )}

          {activeTab === 'web' && (
            <form className="create-url-form" onSubmit={(e) => handleIngestUrlSubmit(e, 'web')}>
              <label htmlFor="web-url-input">Website or Documentation URL</label>
              <div className="create-url-row">
                <input
                  id="web-url-input"
                  type="url"
                  className="input"
                  placeholder="https://example.com/lecture-notes"
                  value={webUrl}
                  onChange={(e) => setWebUrl(e.target.value)}
                />
                <button type="submit" className="btn btn-primary" disabled={aiProcessing}>
                  <Globe size={16} aria-hidden="true" />
                  <span>Import Article</span>
                </button>
              </div>
              <p className="create-ingest-note">
                Extracts main article text server-side without browser CORS limits and saves it for side-by-side reading.
              </p>
            </form>
          )}

          {activeTab === 'text' && (
            <form className="create-paste-form" onSubmit={handlePasteTextSubmit}>
              <input
                type="text"
                className="input"
                placeholder="Optional source title (e.g., Week 3 Lecture Notes)"
                value={pastedTitle}
                onChange={(e) => setPastedTitle(e.target.value)}
                aria-label="Source title"
              />
              <textarea
                className="textarea create-paste-textarea"
                rows={7}
                placeholder="Paste syllabus outline, lecture notes, or study text here..."
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                aria-label="Paste syllabus or notes text"
              />
              <div className="create-paste-actions">
                <button type="submit" className="btn btn-primary" disabled={aiProcessing}>
                  <FileText size={16} aria-hidden="true" />
                  <span>Extract Syllabus &amp; Save Source</span>
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="create-manual-divider">
          <span>or start from scratch</span>
          <button type="button" className="btn btn-secondary" onClick={startManualInput}>
            <Type size={16} aria-hidden="true" />
            <span>Type Syllabus Manually</span>
          </button>
        </div>
      </div>
    );
  }

  if (step === 'ocr_processing') {
    return (
      <div className="create-page">
        <div className="loading-container">
          {!aiProcessing ? (
            <>
              <GeneratingState size="lg" label="Reading your file" hint={`${ocrProgress}% complete`} />
              <div className="progress-bar" style={{ width: '100%', maxWidth: '300px' }}>
                <div className="progress-bar-fill" style={{ width: `${ocrProgress}%` }}></div>
              </div>
            </>
          ) : (
            <GeneratingState size="lg" label={processingLabel} hint="Identifying subjects, units, and topics." />
          )}
        </div>
      </div>
    );
  }

  if (step === 'manual_input') {
    return (
      <div className="create-page">
        <button className="btn btn-ghost back-btn" onClick={() => setStep('choose')}>
          <ArrowLeft size={18} /> Back
        </button>
        <div className="create-hero">
          <h1>Enter Subject Name</h1>
          <p>You can add units and topics in the next step.</p>
        </div>
        <div className="manual-form glass-card">
          <input
            className="input"
            placeholder="e.g. Operating Systems, Data Structures..."
            value={manualSubject}
            onChange={(e) => setManualSubject(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleManualNext()}
            autoFocus
          />
          <button className="btn btn-primary btn-lg" onClick={handleManualNext}>
            Continue to Structure <ArrowLeft size={16} style={{ transform: 'rotate(180deg)' }} />
          </button>
        </div>
      </div>
    );
  }

  // step === 'review'
  return (
    <div className="create-page">
      <button className="btn btn-ghost back-btn" onClick={() => { setUploadError(null); setStep('choose'); }}>
        <ArrowLeft size={18} /> Start Over
      </button>

      <div className="review-header">
        <div className="review-subject-edit">
          <label>Subject Name</label>
          <input
            className="input subject-name-input"
            value={subjectTitle}
            onChange={(e) => setSubjectTitle(e.target.value)}
            disabled={aiProcessing}
          />
        </div>
        <div className="review-actions">
          <button className="btn btn-secondary" onClick={addUnit} disabled={aiProcessing}>
            <Plus size={16} /> Add Unit
          </button>
          <button className="btn btn-primary btn-lg" onClick={handleSave} disabled={aiProcessing || units.length === 0}>
            {aiProcessing ? <Loader size={16} className="spin-icon" /> : <Check size={16} />} Save Subject
          </button>
        </div>
      </div>

      {uploadError && (
        <GenerationError
          title="Couldn't finish reading that file"
          message={uploadError}
          onRetry={lastFile ? () => processFile(lastFile) : undefined}
          retrying={aiProcessing}
          className="create-upload-error"
        />
      )}

      <div className="review-units">
        {units.map((unit, ui) => (
          <div key={unit.id} className="glass-card review-unit">
            <div className="unit-header">
              <div className="unit-reorder">
                <button className="btn btn-ghost btn-icon" onClick={() => moveUnit(ui, -1)} disabled={ui === 0}>▲</button>
                <button className="btn btn-ghost btn-icon" onClick={() => moveUnit(ui, 1)} disabled={ui === units.length - 1}>▼</button>
              </div>
              <input
                className="input unit-title-input"
                value={unit.title}
                onChange={(e) => updateUnitTitle(unit.id, e.target.value)}
                placeholder="Unit title"
              />
              <button className="btn btn-danger btn-sm" onClick={() => deleteUnit(unit.id)}>
                <Trash2 size={14} />
              </button>
            </div>

            <div className="unit-topics">
              {unit.topics.map((topic, ti) => (
                <div key={topic.id} className="topic-row">
                  <div className="topic-reorder">
                    <button className="btn btn-ghost btn-icon" onClick={() => moveTopic(unit.id, ti, -1)} disabled={ti === 0}>▲</button>
                    <button className="btn btn-ghost btn-icon" onClick={() => moveTopic(unit.id, ti, 1)} disabled={ti === unit.topics.length - 1}>▼</button>
                  </div>
                  <input
                    className="input topic-input"
                    value={topic.title}
                    onChange={(e) => updateTopicTitle(unit.id, topic.id, e.target.value)}
                    placeholder="Topic title"
                  />
                  <button className="btn btn-ghost btn-icon" onClick={() => deleteTopic(unit.id, topic.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {!aiProcessing && (
                <button className="btn btn-secondary btn-sm add-topic-btn" onClick={() => addTopic(unit.id)}>
                  <Plus size={14} /> Add Topic
                </button>
              )}
            </div>
          </div>
        ))}
        {aiProcessing && (
          <div className="glass-card review-unit">
            <GeneratingState inline label="Parsing units and topics" hint="This usually takes a few seconds." />
          </div>
        )}
      </div>
    </div>
  );
}
