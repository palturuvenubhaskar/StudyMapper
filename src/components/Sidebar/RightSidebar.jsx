import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, BookOpen, FileText, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../data/db';
import { deleteSubject, deleteQuestionBank } from '../../data/repository';
import { useToast } from '../../components/ToastProvider/ToastProvider';
import PomodoroTimer from '../PomodoroTimer/PomodoroTimer';
import './RightSidebar.css';

export default function RightSidebar() {
  const navigate = useNavigate();
  const toast = useToast();
  const subjects = useLiveQuery(() => db.subjects.toArray()) || [];
  const qbanks = useLiveQuery(() => db.question_banks.toArray()) || [];
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    if (!confirmDelete) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setConfirmDelete(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDelete]);

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.type === 'subject') {
        await deleteSubject(confirmDelete.id);
        toast('Subject deleted', 'success');
      } else {
        await deleteQuestionBank(confirmDelete.id);
        toast('Question bank deleted', 'success');
      }
    } catch {
      toast('Failed to delete', 'error');
    }
    setConfirmDelete(null);
  };

  return (
    <aside className="right-sidebar" aria-label="Focus timer and quick library">
      {confirmDelete && (
        <div className="rs-delete-overlay" onClick={() => setConfirmDelete(null)}>
          <div
            className="rs-delete-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rs-delete-title"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="rs-delete-badge" aria-hidden="true">
              <Trash2 size={20} />
            </span>
            <h4 id="rs-delete-title">Delete “{confirmDelete.title}”?</h4>
            <p>This permanently removes it from your local workspace.</p>
            <div className="rs-delete-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmDelete(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={handleConfirmDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <PomodoroTimer />

      <div className="rs-section-header">
        <h3 className="rs-section-title">Your Subjects</h3>
        <button type="button" className="rs-section-link" onClick={() => navigate('/create')}>
          New <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="rs-courses-list">
        {subjects.slice(0, 4).map((sub) => (
          <div key={sub.id} className="rs-course-item">
            <button
              type="button"
              className="rs-course-link"
              onClick={() => navigate(`/subject/${sub.id}`)}
            >
              <span className="rs-course-icon rs-course-icon--subject" aria-hidden="true">
                <BookOpen size={17} />
              </span>
              <span className="rs-course-info">
                <span className="rs-course-title">{sub.title}</span>
              </span>
            </button>
            <button
              type="button"
              className="rs-item-delete-btn"
              onClick={() => setConfirmDelete({ type: 'subject', id: sub.id, title: sub.title })}
              aria-label={`Delete subject ${sub.title}`}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
        {subjects.length === 0 && (
          <div className="rs-empty-note">
            No subjects yet.
          </div>
        )}
      </div>

      <div className="rs-section-header rs-section-header--spaced">
        <h3 className="rs-section-title">Question Banks</h3>
        <button type="button" className="rs-section-link" onClick={() => navigate('/qb/create')}>
          New <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="rs-courses-list">
        {qbanks.slice(0, 4).map((qb) => (
          <div key={qb.id} className="rs-course-item">
            <button
              type="button"
              className="rs-course-link"
              onClick={() => navigate(`/qb/${qb.id}`)}
            >
              <span className="rs-course-icon rs-course-icon--qbank" aria-hidden="true">
                <FileText size={17} />
              </span>
              <span className="rs-course-info">
                <span className="rs-course-title">{qb.title}</span>
              </span>
            </button>
            <button
              type="button"
              className="rs-item-delete-btn"
              onClick={() => setConfirmDelete({ type: 'qbank', id: qb.id, title: qb.title })}
              aria-label={`Delete question bank ${qb.title}`}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
        {qbanks.length === 0 && (
          <div className="rs-empty-note">
            No question banks yet.
          </div>
        )}
      </div>
    </aside>
  );
}
