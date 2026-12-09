import { useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { GeneratingDots } from '../../components/GeneratingState/GeneratingState';

const GOAL_PRESETS = [
  'Full-Stack React & Node.js Developer',
  'AI & Machine Learning Engineer',
  'Backend & Distributed Systems Engineer',
  'Placement DSA & System Design Prep',
];

export default function ProfileSetup({ onSubmit, loading, existingProfile }) {
  const [topic, setTopic] = useState(existingProfile?.career_goal || '');

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!topic.trim() || loading) return;
    onSubmit({ career_goal: topic.trim() });
  };

  return (
    <form className="profile-setup surface-card" onSubmit={handleSubmit}>
      <div className="setup-header">
        <span className="setup-badge" aria-hidden="true">
          <Sparkles size={18} />
        </span>
        <h2>Build a personalized roadmap</h2>
        <p>
          Describe your target role or skill goal. StudyMapper sequences existing roadmaps into a
          step-by-step curriculum you can track offline.
        </p>
      </div>

      <div className="setup-presets" role="group" aria-label="Suggested career goals">
        <span className="setup-presets-label">Quick starting goals</span>
        <div className="setup-preset-list">
          {GOAL_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`setup-preset-chip ${topic.trim() === preset ? 'is-selected' : ''}`}
              onClick={() => setTopic(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      <div className="setup-form">
        <div className="form-group">
          <label htmlFor="custom-roadmap-goal">Target role or learning goal</label>
          <textarea
            id="custom-roadmap-goal"
            className="textarea"
            rows={4}
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            placeholder="e.g. I want to move from Python scripting into backend engineering with FastAPI, PostgreSQL, and Docker."
          />
          <span className="setup-helper">
            Include your current baseline and timeline if you want a tighter sequence.
          </span>
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-lg setup-submit"
          disabled={!topic.trim() || loading}
        >
          {loading ? (
            <>
              <GeneratingDots size="sm" /> Generating roadmap...
            </>
          ) : (
            <>
              <ArrowRight size={18} aria-hidden="true" /> Generate my roadmap
            </>
          )}
        </button>
      </div>
    </form>
  );
}
