import React from 'react';
import { getLevelTitle } from '../../core/gamification/xpEngine';
import './LevelBadge.css';

export default function LevelBadge({ level, percentage, progress }) {
  const title = getLevelTitle(level);
  const remaining = progress ? Math.max(0, progress.xpNeeded - progress.xpIntoCurrentLevel) : 0;
  const clampedPct = Math.max(0, Math.min(100, percentage || 0));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clampedPct / 100) * circumference;

  return (
    <div className="level-badge-premium">
      <div className="level-orb">
        <svg viewBox="0 0 92 92" className="level-svg" aria-hidden="true">
          <circle cx="46" cy="46" r={radius} className="orb-bg" />
          <circle
            cx="46"
            cy="46"
            r={radius}
            className="orb-progress"
            style={{
              strokeDasharray: `${circumference}`,
              strokeDashoffset: `${dashOffset}`,
            }}
          />
        </svg>
        <div className="level-orb-core">
          <span className="level-orb-kicker">LVL</span>
          <span className="level-number-display" aria-label={`Level ${level}`}>{level}</span>
        </div>
      </div>

      <div className="level-info-display">
        <div className="level-title-row">
          <span className="level-title-text">{title}</span>
          <span className="level-rank-pill">Level {level}</span>
        </div>

        {progress && (
          <div className="gamification-xp-inline">
            <div
              className="xp-bar-container-inline"
              role="progressbar"
              aria-valuenow={progress.percentage}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progress to level ${level + 1}`}
            >
              <div className="xp-bar-fill-inline" style={{ width: `${progress.percentage}%` }} />
            </div>
            <div className="xp-text-inline">
              <span className="xp-fraction tabular-nums">
                {progress.xpIntoCurrentLevel} / {progress.xpNeeded} XP
              </span>
              <span className="xp-remaining tabular-nums">
                {remaining} XP to Level {level + 1}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
