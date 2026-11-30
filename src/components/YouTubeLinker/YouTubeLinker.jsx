import React, { useState } from 'react';
import { ExternalLink, Loader, Play, Plus } from 'lucide-react';
import { ingestExternalUrl } from '../../core/api/ingestService';
import { saveSubjectSource } from '../../data/repository';
import { useToast } from '../ToastProvider/ToastProvider';
import './YouTubeLinker.css';

export default function YouTubeLinker({ queries = [], subjectId = null, onTranscriptImported }) {
  const toast = useToast();
  const [videoUrl, setVideoUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState(null);

  const handleLinkClick = (query) => {
    const encodedQuery = encodeURIComponent(query);
    window.open(`https://www.youtube.com/results?search_query=${encodedQuery}`, '_blank', 'noopener,noreferrer');
  };

  const handleImportTranscript = async (e) => {
    e.preventDefault();
    const url = videoUrl.trim();
    if (!url || !subjectId) return;
    setImporting(true);
    setImportError(null);
    try {
      const data = await ingestExternalUrl(url);
      const blob = new Blob([data.fullText], { type: 'text/plain' });
      const saved = await saveSubjectSource(subjectId, {
        file: blob,
        fileName: `${(data.title || 'YouTube Lecture').slice(0, 60)}.txt`,
        mimeType: 'text/plain',
        pages: data.pages || [{ page: 1, text: data.fullText }],
      });
      setVideoUrl('');
      toast?.(`Imported transcript "${data.title}"`, 'success');
      onTranscriptImported?.(saved);
    } catch (err) {
      setImportError(err?.message || 'Could not import YouTube transcript.');
    } finally {
      setImporting(false);
    }
  };

  if ((!queries || queries.length === 0) && !subjectId) return null;

  return (
    <div className="ts-panel youtube-linker">
      <div className="linker-head">
        <span className="ts-eyebrow">Watch &amp; Import</span>
        <h2 className="linker-title">Recommended Video Searches</h2>
        <p className="linker-subtitle">Open YouTube with a ready-made search or paste a lecture URL to save its transcript.</p>
      </div>

      {queries && queries.length > 0 && (
        <div className="video-grid">
          {queries.map((query, idx) => (
            <button
              key={idx}
              type="button"
              className="video-card"
              onClick={() => handleLinkClick(query)}
            >
              <span className="video-thumbnail-mock" aria-hidden="true">
                <span className="play-icon"><Play size={14} fill="currentColor" /></span>
              </span>
              <span className="video-info">
                <span className="video-title">"{query}"</span>
                <span className="video-action">
                  Search <ExternalLink size={11} />
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      {subjectId && (
        <form className="linker-import-form" onSubmit={handleImportTranscript}>
          <input
            type="url"
            className="input"
            placeholder="Paste a YouTube lecture URL to import its transcript…"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            aria-label="YouTube lecture URL"
          />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={importing || !videoUrl.trim()}>
            {importing ? <Loader size={13} className="spin-icon" /> : <Plus size={13} />}
            <span>{importing ? 'Importing…' : 'Import Transcript'}</span>
          </button>
          {importError && <p className="linker-import-error" role="alert">{importError}</p>}
        </form>
      )}
    </div>
  );
}
