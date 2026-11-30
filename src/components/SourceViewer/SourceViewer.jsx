import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileText,
  Loader,
  Plus,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { extractSourceFromFile, findBestMatchingPage } from '../../core/ocr/fileParserService';
import { saveSubjectSource } from '../../data/repository';
import { useToast } from '../ToastProvider/ToastProvider';
import './SourceViewer.css';

const parsePages = (source) => {
  if (!source?.pages_json) return [];
  try {
    const parsed = JSON.parse(source.pages_json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export default function SourceViewer({
  subjectId,
  sources = [],
  selectedSourceId,
  onSelectSource,
  activePage = 1,
  onPageChange,
  topicTitle = '',
  onSourceUploaded,
  onClose,
}) {
  const toast = useToast();
  const fileInputRef = useRef(null);
  const canvasRef = useRef(null);
  const pdfDocRef = useRef({ sourceId: null, doc: null });

  const [viewMode, setViewMode] = useState('visual'); // 'visual' | 'text'
  const [zoom, setZoom] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [imageUrl, setImageUrl] = useState(null);

  const selectedSource = useMemo(() => {
    if (!sources || sources.length === 0) return null;
    return sources.find((s) => s.id === selectedSourceId) || sources[0];
  }, [sources, selectedSourceId]);

  const pages = useMemo(() => parsePages(selectedSource), [selectedSource]);

  const mime = (selectedSource?.mime_type || '').toLowerCase();
  const fileName = (selectedSource?.file_name || '').toLowerCase();
  const isPdf = Boolean(
    selectedSource && (mime.includes('pdf') || fileName.endsWith('.pdf')) && selectedSource.blob,
  );
  const isImage = Boolean(
    selectedSource && mime.startsWith('image/') && selectedSource.blob,
  );

  const totalPages = Math.max(
    1,
    isPdf ? numPages : pages.length || selectedSource?.page_count || 1,
  );
  const clampedPage = Math.max(1, Math.min(totalPages, activePage || 1));

  // Image Object URL lifecycle
  useEffect(() => {
    if (!isImage || !selectedSource?.blob) {
      setImageUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(selectedSource.blob);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [isImage, selectedSource]);

  // Reset cached PDF instance when source changes
  useEffect(() => {
    setPdfError(null);
    if (!isPdf) {
      pdfDocRef.current = { sourceId: null, doc: null };
      setNumPages(Math.max(1, pages.length || selectedSource?.page_count || 1));
    }
  }, [selectedSource?.id, isPdf, pages.length, selectedSource?.page_count]);

  // Render active PDF page onto canvas
  useEffect(() => {
    if (!isPdf || viewMode !== 'visual' || !selectedSource?.blob) return undefined;
    let cancelled = false;
    let renderTask = null;

    const renderPdfPage = async () => {
      setPdfLoading(true);
      setPdfError(null);
      try {
        let doc =
          pdfDocRef.current.sourceId === selectedSource.id ? pdfDocRef.current.doc : null;

        if (!doc) {
          const [pdfjsLib, { default: pdfWorker }] = await Promise.all([
            import('pdfjs-dist'),
            import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
          ]);
          if (cancelled) return;
          pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
          const buffer = await selectedSource.blob.arrayBuffer();
          if (cancelled) return;
          doc = await pdfjsLib.getDocument({ data: buffer }).promise;
          if (cancelled) return;
          pdfDocRef.current = { sourceId: selectedSource.id, doc };
        }

        setNumPages(doc.numPages || 1);
        const targetPage = Math.max(1, Math.min(doc.numPages || 1, clampedPage));
        const page = await doc.getPage(targetPage);
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale: 1.15 * zoom });
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch (err) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          console.error('PDF render error:', err);
          setPdfError('Could not render PDF page visually. Switched to extracted text.');
        }
      } finally {
        if (!cancelled) setPdfLoading(false);
      }
    };

    renderPdfPage();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {
        // ignore cancellation errors
      }
    };
  }, [isPdf, viewMode, selectedSource, clampedPage, zoom]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !subjectId) return;
    setUploading(true);
    try {
      const { pages: extractedPages } = await extractSourceFromFile(file);
      const saved = await saveSubjectSource(subjectId, { file, pages: extractedPages });
      onSourceUploaded?.(saved);
      onSelectSource?.(saved.id);
      onPageChange?.(1);
      toast(`Saved "${file.name}"`, 'success');
    } catch (err) {
      console.error(err);
      toast(err?.message || 'Failed to upload source file.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleJumpToTopicMatch = () => {
    if (!pages.length) return;
    const matched = findBestMatchingPage(pages, topicTitle);
    onPageChange?.(matched);
    toast(`Jumped to page ${matched}`, 'info');
  };

  const activePageText =
    pages.find((p) => p.page === clampedPage)?.text ||
    pages[clampedPage - 1]?.text ||
    '';

  return (
    <aside className="sv-source-pane" aria-label="Course source viewer">
      <div className="sv-source-topbar">
        <div className="sv-source-title-row">
          <FileText size={15} aria-hidden="true" />
          <span className="sv-source-heading">Source Material</span>
          {sources.length > 0 && (
            <select
              className="sv-source-select"
              aria-label="Select uploaded source"
              value={selectedSource?.id || ''}
              onChange={(e) => {
                onSelectSource?.(e.target.value);
                onPageChange?.(1);
              }}
            >
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.file_name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="sv-source-top-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.doc,.txt,.md,image/*"
            hidden
            onChange={handleUpload}
          />
          <button
            type="button"
            className="sv-source-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            title="Upload PDF, DOCX, or Image"
          >
            {uploading ? <Loader size={13} className="spin-icon" /> : <Plus size={13} />}
            <span>Add</span>
          </button>
          {onClose && (
            <button
              type="button"
              className="sv-source-btn is-icon"
              onClick={onClose}
              aria-label="Hide source viewer"
              title="Hide source"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {!selectedSource ? (
        <div className="sv-source-empty">
          <FileText size={32} aria-hidden="true" />
          <h3>No sources attached yet</h3>
          <p>
            Upload a lecture PDF, slide deck, or syllabus image to inspect it side-by-side with your notes.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? <Loader size={14} className="spin-icon" /> : <Plus size={14} />}
            <span>{uploading ? 'Uploading…' : 'Upload Source File'}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="sv-source-controls">
            <div className="sv-source-pager">
              <button
                type="button"
                className="sv-source-btn is-icon"
                onClick={() => onPageChange?.(Math.max(1, clampedPage - 1))}
                disabled={clampedPage <= 1}
                aria-label="Previous page"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="sv-source-page-indicator tabular-nums">
                Page
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={clampedPage}
                  aria-label="Page number"
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (Number.isFinite(n)) {
                      onPageChange?.(Math.max(1, Math.min(totalPages, n)));
                    }
                  }}
                />
                of {totalPages}
              </span>
              <button
                type="button"
                className="sv-source-btn is-icon"
                onClick={() => onPageChange?.(Math.min(totalPages, clampedPage + 1))}
                disabled={clampedPage >= totalPages}
                aria-label="Next page"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="sv-source-tools">
              {pages.length > 1 && topicTitle && (
                <button
                  type="button"
                  className="sv-source-btn"
                  onClick={handleJumpToTopicMatch}
                  title="Jump to page matching this topic"
                >
                  <Crosshair size={13} aria-hidden="true" />
                  <span>Sync Topic</span>
                </button>
              )}

              {(isPdf || isImage) && (
                <>
                  <button
                    type="button"
                    className={`sv-source-btn ${viewMode === 'text' ? 'is-active' : ''}`}
                    onClick={() => setViewMode((m) => (m === 'visual' ? 'text' : 'visual'))}
                  >
                    {viewMode === 'visual' ? 'Text' : 'Page View'}
                  </button>
                  {viewMode === 'visual' && (
                    <div className="sv-source-zoom">
                      <button
                        type="button"
                        className="sv-source-btn is-icon"
                        onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                        aria-label="Zoom out"
                      >
                        <ZoomOut size={13} />
                      </button>
                      <button
                        type="button"
                        className="sv-source-btn is-icon"
                        onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}
                        aria-label="Zoom in"
                      >
                        <ZoomIn size={13} />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="sv-source-canvas-area">
            {isPdf && viewMode === 'visual' && !pdfError ? (
              <div className="sv-source-pdf-wrap">
                {pdfLoading && (
                  <div className="sv-source-pdf-loading">
                    <Loader size={18} className="spin-icon" />
                    <span>Rendering page {clampedPage}…</span>
                  </div>
                )}
                <canvas ref={canvasRef} className="sv-source-pdf-canvas" />
              </div>
            ) : isImage && viewMode === 'visual' && imageUrl ? (
              <div className="sv-source-image-wrap">
                <img
                  src={imageUrl}
                  alt={selectedSource.file_name}
                  style={{ width: `${Math.round(zoom * 100)}%` }}
                />
              </div>
            ) : (
              <div className="sv-source-text-view">
                {pdfError && <p className="sv-source-fallback-note">{pdfError}</p>}
                {activePageText ? (
                  <pre className="sv-source-extracted-text">{activePageText}</pre>
                ) : (
                  <p className="sv-source-no-text">
                    No extracted text recorded for page {clampedPage}.
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
