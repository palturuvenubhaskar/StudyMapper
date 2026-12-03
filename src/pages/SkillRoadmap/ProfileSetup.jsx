import { useState } from 'react';
import { ArrowRight, Compass } from 'lucide-react';
import { GeneratingDots } from '../../components/GeneratingState/GeneratingState';

export default function ProfileSetup({ onSubmit, loading, existingProfile }) {
  const [topic, setTopic] = useState(existingProfile?.career_goal || '');

  return (
    <div className="profile-setup glass-card">
      <div className="setup-header">
        <Compass size={32} color="var(--accent-brand)" />
        <h2>Create a Custom Roadmap</h2>
        <p>Tell us what you want to learn. We will build a custom curriculum for you!</p>
      </div>

      <div className="setup-form">
        <div className="form-group">
          <textarea
            className="input"
            rows="4"
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="e.g. I want to become a full stack web3 developer, or I want to master AI and Machine Learning..."
          />
        </div>

        <button 
          className="btn btn-primary btn-lg" 
          onClick={() => onSubmit({ career_goal: topic })} 
          disabled={!topic.trim() || loading}
        >
          {loading ? (
            <><GeneratingDots size="sm" /> Generating Roadmap...</>
          ) : (
            <><ArrowRight size={18} /> Generate My Roadmap</>
          )}
        </button>
      </div>
    </div>
  );
}
