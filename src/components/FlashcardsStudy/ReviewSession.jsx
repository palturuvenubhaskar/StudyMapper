import React, { useState, useEffect, useCallback, useRef } from 'react';
import { RotateCcw, CheckCircle2, X } from 'lucide-react';
import SwipeCard from './SwipeCard';
import MnemonicGenerator from './MnemonicGenerator';
import { calculateNextReview, mapRatingToSM2, previewInterval } from '../../core/flashcards/srs';
import * as repository from '../../data/repository';
import { updateQuestProgress } from '../../core/gamification/dailyQuests';
import { awardXP } from '../../core/gamification/xpEngine';
import { checkAchievements } from '../../core/gamification/achievementChecker';

const RATINGS = [
  { key: 'again', userRating: 1, label: 'Again', kbd: '1', tone: 'again' },
  { key: 'hard', userRating: 2, label: 'Hard', kbd: '2', tone: 'hard' },
  { key: 'good', userRating: 3, label: 'Good', kbd: '3', tone: 'good' },
  { key: 'easy', userRating: 4, label: 'Easy', kbd: '4', tone: 'easy' },
];

const ReviewSession = ({ deckId, deckIds, includeAll = false, title, onFinish }) => {
  const [cards, setCards] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reviewMessage, setReviewMessage] = useState('');
  const [isFlipped, setIsFlipped] = useState(false);
  const [hasRevealed, setHasRevealed] = useState(false);
  const [ratingCounts, setRatingCounts] = useState({ again: 0, hard: 0, good: 0, easy: 0 });
  const timerRef = useRef(null);

  const deckIdsKey = deckIds ? deckIds.join(',') : (deckId || '');

  useEffect(() => {
    let active = true;
    const loadCards = async () => {
      setLoading(true);
      try {
        const ids = deckIdsKey ? deckIdsKey.split(',').filter(Boolean) : [];
        let allCards = [];
        for (const id of ids) {
          const deckCards = await repository.db.flashcards
            .where('deck_id')
            .equals(id)
            .toArray();
          allCards = allCards.concat(deckCards);
        }

        const today = new Date().toISOString().split('T')[0];

        // Filter cards due today or earlier (or all cards when includeAll is enabled)
        const sessionCards = includeAll
          ? [...allCards]
          : allCards.filter((c) => !c.next_review_date || c.next_review_date <= today);

        // Shuffle cards
        sessionCards.sort(() => 0.5 - Math.random());

        if (active) {
          setCards(sessionCards);
          setCurrentIndex(0);
          setIsFlipped(false);
          setHasRevealed(false);
          setRatingCounts({ again: 0, hard: 0, good: 0, easy: 0 });
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadCards();
    return () => {
      active = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [deckIdsKey, includeAll]);

  const handleReveal = useCallback(() => {
    setIsFlipped((prev) => !prev);
    setHasRevealed(true);
  }, []);

  const handleRate = useCallback(
    async (userRating) => {
      if (reviewMessage) return;
      const card = cards[currentIndex];
      if (!card) return;

      const sm2Rating = mapRatingToSM2(userRating);

      const { nextInterval, nextRepetitions, nextEF } = calculateNextReview(
        sm2Rating,
        card.interval || 0,
        card.repetitions || 0,
        card.easiness_factor || 2.5,
      );

      const nextDate = new Date();
      nextDate.setDate(nextDate.getDate() + nextInterval);
      const nextDateStr = nextDate.toISOString().split('T')[0];

      // Update DB
      await repository.db.flashcards.update(card.id, {
        interval: nextInterval,
        repetitions: nextRepetitions,
        easiness_factor: nextEF,
        next_review_date: nextDateStr,
        last_review_date: new Date().toISOString(),
      });

      const ratingKey = RATINGS.find((r) => r.userRating === userRating)?.key || 'good';
      setRatingCounts((prev) => ({ ...prev, [ratingKey]: prev[ratingKey] + 1 }));

      try {
        await awardXP('guest', 10, 'flashcard_review', card.id);
        await updateQuestProgress('guest', 'review_flashcard', 1);
        await checkAchievements('guest');
      } catch (e) {
        console.warn('Gamification update failed', e);
      }

      setReviewMessage(
        `Next review: ${nextInterval === 0 ? '<1' : nextInterval} day${nextInterval !== 1 ? 's' : ''}`,
      );
      setIsFlipped(false);
      setHasRevealed(false);

      timerRef.current = setTimeout(() => {
        setReviewMessage('');
        setCurrentIndex((prev) => prev + 1);
      }, 750);
    },
    [cards, currentIndex, reviewMessage],
  );

  // Keyboard shortcuts: Space to flip, 1–4 to rate
  useEffect(() => {
    const handler = (e) => {
      if (
        e.target.tagName === 'INPUT' ||
        e.target.tagName === 'TEXTAREA' ||
        e.target.isContentEditable
      ) {
        return;
      }

      if (reviewMessage || loading || cards.length === 0 || currentIndex >= cards.length) return;

      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        handleReveal();
        return;
      }

      if (!hasRevealed) return;

      const ratingMap = { '1': 1, '2': 2, '3': 3, '4': 4 };
      const r = ratingMap[e.key];
      if (r) {
        e.preventDefault();
        handleRate(r);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [hasRevealed, handleRate, handleReveal, reviewMessage, loading, cards.length, currentIndex]);

  if (loading) {
    return (
      <div className="p-8 text-center text-gray-500">
        Loading your review queue...
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="review-complete" style={{ textAlign: 'center', padding: '4rem 2rem' }}>
        <CheckCircle2
          size={64}
          style={{ color: 'var(--brand-sf-lime-700, #16a34a)', margin: '0 auto 1.5rem auto' }}
        />
        <h2 className="review-complete-heading">No cards due right now</h2>
        <p className="review-complete-sub">
          Come back later or add new material to generate more cards.
        </p>
        <button type="button" className="btn btn-primary" onClick={onFinish}>
          <RotateCcw size={18} /> Back
        </button>
      </div>
    );
  }

  if (currentIndex >= cards.length) {
    return (
      <div className="review-complete" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
        <CheckCircle2
          size={64}
          style={{ color: 'var(--brand-sf-lime-700, #16a34a)', margin: '0 auto 1.25rem auto' }}
        />
        <h2 className="review-complete-heading">Session complete!</h2>
        <p className="review-complete-sub">
          You reviewed all {cards.length} card{cards.length !== 1 ? 's' : ''} in this session.
        </p>
        <div className="review-summary-chips">
          {RATINGS.map((r) => (
            <span key={r.key} className={`review-summary-chip review-summary-chip--${r.tone}`}>
              <strong>{ratingCounts[r.key]}</strong> {r.label}
            </span>
          ))}
        </div>
        <button type="button" className="btn btn-primary" onClick={onFinish}>
          <RotateCcw size={18} /> Done
        </button>
      </div>
    );
  }

  const currentCard = cards[currentIndex];
  const progressPercent = (currentIndex / cards.length) * 100;

  return (
    <div className="review-session">
      {title && <div className="review-session-title">{title}</div>}
      {/* Progress bar header */}
      <div className="review-header">
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onFinish}
          title="Exit Session"
          aria-label="Exit Session"
        >
          <X size={20} />
        </button>
        <div className="review-progress-track">
          <div
            className="review-progress-fill"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <span className="review-counter tabular-nums">
          {currentIndex + 1} / {cards.length}
        </span>
      </div>

      {reviewMessage ? (
        <div className="review-toast">
          <CheckCircle2 size={48} style={{ color: 'var(--brand-sf-lime-700, #10b981)', marginBottom: '1rem' }} />
          <h3 className="review-toast-label">{reviewMessage}</h3>
        </div>
      ) : (
        <>
          <SwipeCard
            key={currentCard.id}
            flashcard={currentCard}
            flipped={isFlipped}
            onFlip={handleReveal}
            onSwipe={(dir) => {
              handleRate(dir === 'left' ? 1 : 3);
            }}
          />

          {/* Show flip hint when not yet revealed */}
          {!hasRevealed && (
            <div className="review-flip-cta">
              <button
                type="button"
                className="btn btn-primary review-flip-btn"
                onClick={handleReveal}
              >
                Tap to reveal
                <kbd>Space</kbd>
              </button>
            </div>
          )}

          {/* 4-button rating bar shown after card has been revealed */}
          {hasRevealed && (
            <div className="review-actions-4" role="group" aria-label="Rate your recall">
              {RATINGS.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className={`review-btn-4 review-btn-4--${r.tone}`}
                  onClick={() => handleRate(r.userRating)}
                >
                  <span className="review-btn-4-interval">
                    {previewInterval(r.userRating, currentCard)}
                  </span>
                  <span className="review-btn-4-label">{r.label}</span>
                  <kbd>{r.kbd}</kbd>
                </button>
              ))}
            </div>
          )}

          <MnemonicGenerator flashcard={currentCard} />
        </>
      )}
    </div>
  );
};

export default ReviewSession;
