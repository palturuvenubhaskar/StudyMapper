import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { extractSyllabusFromText, extractSyllabusFromImage } from '../../core/api/aiService';
import { extractSourceFromFile } from '../../core/ocr/fileParserService';
import { saveSyllabus, saveSubjectSource } from '../../data/repository';
import { useToast } from '../../components/ToastProvider/ToastProvider';
import GeneratingState from '../../components/GeneratingState/GeneratingState';
import GenerationError from '../../components/GenerationError/GenerationError';
import { v4 as uuidv4 } from 'uuid';
import { Upload, Type, ArrowLeft, Loader, Plus, Trash2, GripVertical, Check, Edit3, FileText } from 'lucide-react';
import './CreateSubject.css';

export default function CreateSubject() {
  const navigate = useNavigate();
  const toast = useToast();

  // Steps: 'choose' | 'ocr_processing' | 'manual_input' | 'review'
  const [step, setStep] = useState('choose');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [aiProcessing, setAiProcessing] = useState(false);

  // Extracted/manual data
  const [subjectTitle, setSubjectTitle] = useState('');
  const [units, setUnits] = useState([]); // [{ id, title, topics: [{ id, title }] }]

  // Upload failure + last file, so "Try Again" can re-run the same extraction
  const [uploadError, setUploadError] = useState(null);
  const [lastFile, setLastFile] = useState(null);
  const [pendingSource, setPendingSource] = useState(null);

  // Manual input state
  const [manualSubject, setManualSubject] = useState('');

  // ---- FILE UPLOAD ----
  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processFile(file);
  };

  const processFile = async (file) => {
    if (!file) return;
    setLastFile(file);
    setUploadError(null);
    let partialUnits = [];

    try {
      setStep('ocr_processing');
      setAiProcessing(true);
      
      let result;

      if (file.type.startsWith('image/')) {
        const base64Image = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.readAsDataURL(file);
          reader.onload = () => resolve(reader.result);
          reader.onerror = error => reject(error);
        });
        result = await extractSyllabusFromImage(base64Image);
        
        if (!result || !result.units || result.units.length === 0) {
          setUploadError('The AI could not read a syllabus structure from that file. Try a clearer file or type it manually.');
          setStep('choose');
          return;
        }

        setSubjectTitle(result.subject || 'New Subject');
        const imageText = [
          result.subject,
          ...(result.units || []).map((u) => `${u.title}: ${(u.topics || []).map((t) => (typeof t === 'string' ? t : t.title)).join(', ')}`),
        ]
          .filter(Boolean)
          .join('\n');
        setPendingSource({ file, pages: [{ page: 1, text: imageText }] });
        setUnits(result.units.map((u, i) => ({
          id: uuidv4(),
          title: u.title || `Unit ${i + 1}`,
          topics: (u.topics || []).map(t => typeof t === 'string' ? { id: uuidv4(), title: t, prereq_titles: [] } : { id: uuidv4(), title: t.title || 'Untitled Topic', prereq_titles: t.prereq_titles || [] }),
        })));
        
        setStep('review');
      } else {
        const { fullText, pages } = await extractSourceFromFile(file);
        setPendingSource({ file, pages });

        setSubjectTitle('New Subject...');
        setUnits([]);
        setStep('review'); // Switch to review for streaming
        
        let currentUnits = [];
        result = await extractSyllabusFromText(fullText, (partial) => {
          if (partial.subject && partial.subject !== 'Parsing Subject...') {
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
                      prereq_titles: pt.prereq_titles || []
                   };
                });
                return { id: unitId, title: pu.title || `Unit ${i + 1}`, topics: newTopics };
             });
             currentUnits = newUnits;
             partialUnits = newUnits;
             setUnits(newUnits);
          }
        });
      }
    } catch (err) {
      console.error(err);
      setUploadError('The AI service did not respond. This is usually temporary.');
      setStep(partialUnits.length > 0 ? 'review' : 'choose');
    } finally {
      setAiProcessing(false);
    }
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
          <p>Upload a syllabus file or image for AI extraction, or type your syllabus manually.</p>
        </div>
        {uploadError && (
          <GenerationError
            title="Couldn't read that file"
            message={uploadError}
            onRetry={lastFile ? () => processFile(lastFile) : undefined}
            retrying={aiProcessing}
            className="create-upload-error"
          />
        )}
        <div className="create-options">
          <label className="glass-card create-option" htmlFor="file-upload">
            <Upload size={40} />
            <h3>Upload Syllabus File</h3>
            <p>PDF, DOCX, or Image of a syllabus/index</p>
            <input type="file" id="file-upload" accept=".pdf,.docx,.doc,.txt,.md,image/*" hidden onChange={handleFileUpload} />
          </label>
          <div className="glass-card create-option" onClick={startManualInput}>
            <Type size={40} />
            <h3>Type Manually</h3>
            <p>Add subject, units, and topics one by one</p>
          </div>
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
            <GeneratingState size="lg" label="Parsing your syllabus" hint="Identifying subjects, units, and topics." />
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
