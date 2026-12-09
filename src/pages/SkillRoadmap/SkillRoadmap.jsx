import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  getStudentProfile,
  saveStudentProfile,
  getRoadmapForProfile,
  createRoadmap,
  getSkillsForRoadmap,
  updateRoadmapSkill,
  deleteRoadmapSkill,
  addRoadmapSkill,
  deleteRoadmap,
} from '../../data/repository';
import { callOpenRouter, generateRoadmapPrompt, extractJson, formatAIError } from '../../core/api/aiService';
import { ALL_ROADMAPS } from './data/roadmapCatalog';
import { useToast } from '../../components/ToastProvider/toastContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog';
import { openAICoach } from '../../components/AIAssistant/coachBridge';
import GeneratingState from '../../components/GeneratingState/GeneratingState';
import GenerationError from '../../components/GenerationError/GenerationError';
import ProfileSetup from './ProfileSetup';
import RoadmapBrowser from './RoadmapBrowser';
import RoadmapDetail from './RoadmapDetail';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import './SkillRoadmap.css';

export default function SkillRoadmap() {
  const navigate = useNavigate();
  const { roadmapId } = useParams();
  const toast = useToast();

  // Views: 'browse' | 'detail' | 'custom'
  const [view, setView] = useState(roadmapId ? 'detail' : 'browse');
  const [selectedRoadmapId, setSelectedRoadmapId] = useState(roadmapId || null);

  // Custom AI Roadmap state
  const [profile, setProfile] = useState(null);
  const [roadmap, setRoadmap] = useState(null);
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const lastProfileFormRef = useRef(null);

  const [addingSkill, setAddingSkill] = useState(false);
  const [newSkillName, setNewSkillName] = useState('');

  useDocumentTitle(
    view === 'custom'
      ? 'Custom AI Roadmap'
      : view === 'browse'
        ? 'Skill Roadmaps'
        : undefined,
  );

  // Sync URL params with view state
  useEffect(() => {
    if (roadmapId) {
      setView('detail');
      setSelectedRoadmapId(roadmapId);
    } else {
      setView((prev) => (prev === 'detail' ? 'browse' : prev));
      setSelectedRoadmapId(null);
    }
  }, [roadmapId]);

  const loadCustomData = async () => {
    setLoading(true);
    try {
      const p = await getStudentProfile();
      setProfile(p);
      if (p) {
        const rm = await getRoadmapForProfile(p.id);
        setRoadmap(rm);
        if (rm) {
          const sk = await getSkillsForRoadmap(rm.id);
          setSkills(sk);
        } else {
          setSkills([]);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSelectRoadmap = (id) => {
    setSelectedRoadmapId(id);
    setView('detail');
    navigate(`/roadmap/${id}`);
  };

  const handleBackToBrowse = () => {
    setView('browse');
    setSelectedRoadmapId(null);
    navigate('/roadmap');
  };

  const handleGenerateCustom = async () => {
    setView('custom');
    await loadCustomData();
  };

  const handleProfileSubmit = async (formData) => {
    lastProfileFormRef.current = formData;
    setGenerating(true);
    setGenerateError(null);
    try {
      const profileId = await saveStudentProfile(formData);
      const profileObj = { ...formData, id: profileId };
      setProfile(profileObj);

      const availableRoadmaps = ALL_ROADMAPS.map((r) => `${r.id}: ${r.title}`).join('\n');
      const messages = generateRoadmapPrompt(formData, availableRoadmaps);
      const responseText = await callOpenRouter(messages);
      const skillsData = extractJson(responseText);

      if (skillsData && Array.isArray(skillsData) && skillsData.length > 0) {
        const existingRm = await getRoadmapForProfile(profileId);
        if (existingRm) await deleteRoadmap(existingRm.id);

        const rmId = await createRoadmap(
          profileId,
          `${formData.career_goal} Roadmap`,
          formData.career_goal,
          skillsData,
        );
        const rm = {
          id: rmId,
          profile_id: profileId,
          title: `${formData.career_goal} Roadmap`,
          career_goal: formData.career_goal,
        };
        setRoadmap(rm);
        const sk = await getSkillsForRoadmap(rmId);
        setSkills(sk);
        toast('Custom roadmap generated', 'success');
      } else {
        setGenerateError('The AI response was incomplete. Try again to build your roadmap.');
      }
    } catch (err) {
      console.error(err);
      setGenerateError(formatAIError(err));
    }
    setGenerating(false);
  };

  const handleRegenerateConfirmed = async () => {
    if (!profile) return;
    if (roadmap) await deleteRoadmap(roadmap.id);
    setRoadmap(null);
    setSkills([]);
  };

  const handleViewRoadmap = (targetId) => {
    handleSelectRoadmap(targetId);
  };

  const toggleComplete = async (skill) => {
    const newStatus = skill.status === 'completed' ? 'pending' : 'completed';
    await updateRoadmapSkill(skill.id, { status: newStatus });
    setSkills((prev) => prev.map((s) => (s.id === skill.id ? { ...s, status: newStatus } : s)));
  };

  const handleDeleteSkill = async (event, skillId) => {
    event.stopPropagation();
    await deleteRoadmapSkill(skillId);
    setSkills((prev) => prev.filter((s) => s.id !== skillId));
    toast('Skill removed', 'success');
  };

  const handleAddSkill = async () => {
    if (!newSkillName.trim() || !roadmap) return;
    const skill = await addRoadmapSkill(roadmap.id, newSkillName.trim(), skills.length);
    setSkills((prev) => [...prev, skill]);
    setNewSkillName('');
    setAddingSkill(false);
    toast('Skill added', 'success');
  };

  const moveSkill = async (idx, direction) => {
    const newSkills = [...skills];
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= newSkills.length) return;
    [newSkills[idx], newSkills[targetIdx]] = [newSkills[targetIdx], newSkills[idx]];
    await updateRoadmapSkill(newSkills[idx].id, { order_index: idx });
    await updateRoadmapSkill(newSkills[targetIdx].id, { order_index: targetIdx });
    setSkills(newSkills);
  };

  const completedCount = skills.filter((s) => s.status === 'completed').length;
  const progressPct = skills.length > 0 ? Math.round((completedCount / skills.length) * 100) : 0;

  if (view === 'browse') {
    return (
      <div className="skill-roadmap-page">
        <div className="skill-roadmap-content">
          <RoadmapBrowser
            onSelectRoadmap={handleSelectRoadmap}
            onGenerateCustom={handleGenerateCustom}
          />
        </div>
      </div>
    );
  }

  if (view === 'detail' && selectedRoadmapId) {
    return (
      <div className="skill-roadmap-page">
        <div className="skill-roadmap-content is-detail">
          <RoadmapDetail
            key={selectedRoadmapId}
            roadmapId={selectedRoadmapId}
            onBack={handleBackToBrowse}
            onSelectRoadmap={handleSelectRoadmap}
          />
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="loading-container">
        <GeneratingState label="Loading your roadmap" />
      </div>
    );
  }

  return (
    <div className="skill-roadmap-page">
      <div className="skill-roadmap-content is-custom">
        <div className="custom-topbar">
          <button type="button" className="rd-back-btn" onClick={handleBackToBrowse}>
            <ArrowLeft size={16} aria-hidden="true" />
            All roadmaps
          </button>
        </div>

        <header className="custom-head">
          <div className="custom-head-copy">
            <h1 className="custom-title">
              Custom <em>AI Roadmap</em>
            </h1>
            <p className="custom-subtitle">
              {roadmap?.career_goal
                ? `Tailored sequence for ${roadmap.career_goal}`
                : 'Generate a curated sequence of StudyMapper roadmaps aligned to your career target.'}
            </p>
          </div>
        </header>

        {!profile || !roadmap ? (
          <div className="custom-setup-wrap">
            {generateError && !generating && (
              <GenerationError
                title="Couldn't generate your roadmap"
                message={generateError}
                onRetry={
                  lastProfileFormRef.current
                    ? () => handleProfileSubmit(lastProfileFormRef.current)
                    : undefined
                }
                retrying={generating}
                className="roadmap-generate-error"
              />
            )}
            <ProfileSetup onSubmit={handleProfileSubmit} loading={generating} existingProfile={profile} />
          </div>
        ) : (
          <div className="custom-body">
            <div className="roadmap-progress-section surface-card">
              <div className="custom-progress-top">
                <div className="progress-info">
                  <span className="custom-progress-label">Curriculum progress</span>
                  <span className="custom-progress-count">
                    {completedCount} of {skills.length} milestones complete
                  </span>
                </div>
                <span className="custom-progress-pct">
                  {progressPct}<small>%</small>
                </span>
              </div>

              <div className="custom-progress-bar" aria-hidden="true">
                <div className="custom-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>

              <div className="roadmap-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setAddingSkill((prev) => !prev)}
                >
                  <Plus size={14} aria-hidden="true" />
                  Add milestone
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    openAICoach(
                      `I am following a custom roadmap for "${roadmap.career_goal}" (${progressPct}% complete). Help me plan my next study session.`,
                    )
                  }
                >
                  <Sparkles size={14} aria-hidden="true" />
                  Ask AI Coach
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmRegenerate(true)}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  Start over
                </button>
              </div>
            </div>

            {addingSkill && (
              <div className="add-skill-row surface-card">
                <label htmlFor="custom-add-skill-input" className="sr-only">
                  Milestone title
                </label>
                <input
                  id="custom-add-skill-input"
                  className="input"
                  value={newSkillName}
                  onChange={(event) => setNewSkillName(event.target.value)}
                  placeholder="Enter a skill or milestone name..."
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') handleAddSkill();
                    if (event.key === 'Escape') setAddingSkill(false);
                  }}
                  autoFocus
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={handleAddSkill}>
                  Add
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAddingSkill(false)}>
                  Cancel
                </button>
              </div>
            )}

            <div className="roadmap-timeline">
              {skills.map((skill, idx) => {
                const isCompleted = skill.status === 'completed';
                return (
                  <div key={skill.id} className={`timeline-item ${isCompleted ? 'completed' : ''}`}>
                    <div className="timeline-connector">
                      <button
                        type="button"
                        className={`timeline-dot ${isCompleted ? 'dot-completed' : ''}`}
                        onClick={() => toggleComplete(skill)}
                        aria-label={isCompleted ? `Mark ${skill.name} incomplete` : `Mark ${skill.name} complete`}
                      >
                        {isCompleted ? <Check size={14} strokeWidth={3} /> : <span>{idx + 1}</span>}
                      </button>
                      {idx < skills.length - 1 && <div className="timeline-line" aria-hidden="true" />}
                    </div>

                    <article className="timeline-card surface-card">
                      <div className="timeline-card-header">
                        <div className="skill-info">
                          <span className="skill-number">Step {String(idx + 1).padStart(2, '0')}</span>
                          <h3>{skill.name}</h3>
                          {skill.estimated_time && (
                            <span className="badge">
                              <Clock size={11} aria-hidden="true" />
                              {skill.estimated_time}
                            </span>
                          )}
                          {isCompleted && <span className="badge badge-success">Completed</span>}
                        </div>

                        <div className="skill-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => moveSkill(idx, -1)}
                            disabled={idx === 0}
                            aria-label={`Move ${skill.name} up`}
                            title="Move up"
                          >
                            <ChevronUp size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => moveSkill(idx, 1)}
                            disabled={idx === skills.length - 1}
                            aria-label={`Move ${skill.name} down`}
                            title="Move down"
                          >
                            <ChevronDown size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={(event) => handleDeleteSkill(event, skill.id)}
                            aria-label={`Remove ${skill.name}`}
                            title="Remove milestone"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      {skill.why_important && <p className="skill-why">{skill.why_important}</p>}

                      <div className="timeline-card-footer">
                        {skill.target_roadmap_id && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleViewRoadmap(skill.target_roadmap_id)}
                          >
                            Open full roadmap
                            <ArrowRight size={14} aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            openAICoach(
                              `I'm working on "${skill.name}" as part of my "${roadmap.career_goal}" roadmap. Give me a study checklist and practice project ideas.`,
                            )
                          }
                        >
                          <Sparkles size={13} aria-hidden="true" />
                          Study with AI Coach
                        </button>
                      </div>
                    </article>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <ConfirmDialog
          isOpen={confirmRegenerate}
          onClose={() => setConfirmRegenerate(false)}
          onConfirm={handleRegenerateConfirmed}
          title="Replace custom roadmap?"
          description="Starting over clears your current custom milestones so you can generate a fresh path."
          confirmLabel="Start over"
          variant="danger"
        />
      </div>
    </div>
  );
}
