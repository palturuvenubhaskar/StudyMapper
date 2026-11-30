import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import SourceViewer from './SourceViewer';
import TopicStudy from '../../pages/TopicStudy/TopicStudy';
import { ToastProvider } from '../ToastProvider/ToastProvider';
import { db } from '../../data/db';
import { saveSubjectSource, getSourcesForSubject, deleteSubject } from '../../data/repository';
import { findBestMatchingPage } from '../../core/ocr/fileParserService';

beforeAll(() => {
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

describe('Source Storage, SourceViewer & TopicStudy Split Workspace', () => {
  beforeEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  it('finds best matching page from extracted chunks and cascades subject_sources deletion', async () => {
    const pages = [
      { page: 1, text: 'Syllabus overview and grading policy' },
      { page: 2, text: 'Process scheduling queues and CPU burst' },
      { page: 3, text: 'Deadlock prevention and Coffman conditions in depth' },
    ];
    expect(findBestMatchingPage(pages, 'Deadlock Prevention')).toBe(3);

    await db.subjects.add({ id: 'sub-1', title: 'OS', created_at: '2026-01-01T00:00:00Z' });
    const file = new Blob(['demo'], { type: 'text/plain' });
    await saveSubjectSource('sub-1', { file, fileName: 'os-notes.txt', mimeType: 'text/plain', pages });

    const fetched = await getSourcesForSubject('sub-1');
    expect(fetched).toHaveLength(1);
    expect(fetched[0].page_count).toBe(3);

    await deleteSubject('sub-1');
    expect(await db.subject_sources.count()).toBe(0);
  });

  it('navigates pages and jumps to topic-matching page in SourceViewer', () => {
    const onPageChange = vi.fn();
    const pages = [
      { page: 1, text: 'Introduction to Databases' },
      { page: 2, text: 'Normalization and BCNF decomposition rules' },
    ];
    const source = {
      id: 'src-1',
      subject_id: 'sub-1',
      file_name: 'dbms-slides.txt',
      mime_type: 'text/plain',
      page_count: 2,
      pages_json: JSON.stringify(pages),
    };

    render(
      <ToastProvider>
        <SourceViewer
          subjectId="sub-1"
          sources={[source]}
          selectedSourceId="src-1"
          onSelectSource={vi.fn()}
          activePage={1}
          onPageChange={onPageChange}
          topicTitle="BCNF Normalization"
        />
      </ToastProvider>,
    );

    expect(screen.getByText('Introduction to Databases')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next page/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole('button', { name: /Sync Topic/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('opens desktop resizable split view and mobile Notes | Source tabs in TopicStudy', async () => {
    await db.subjects.add({ id: 'sub-os', title: 'Operating Systems', created_at: '2026-01-01T00:00:00Z' });
    await db.units.add({ id: 'u-1', subject_id: 'sub-os', title: 'Memory', order_index: 0 });
    await db.topics.add({ id: 't-vm', unit_id: 'u-1', title: 'Virtual Memory', order_index: 0, has_content: 1 });
    await db.topic_contents.add({
      id: 'tc-1',
      topic_id: 't-vm',
      is_latest: 1,
      generated_json: JSON.stringify({
        introduction: 'Virtual memory isolates process address spaces.',
      }),
    });
    await saveSubjectSource('sub-os', {
      fileName: 'lecture.txt',
      mimeType: 'text/plain',
      pages: [
        { page: 1, text: 'Course syllabus and prerequisites' },
        { page: 2, text: 'Virtual Memory paging hardware and TLB hits' },
      ],
    });

    // Desktop viewport (matchMedia -> true)
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    const desktopRender = render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/topic/t-vm']}>
          <Routes>
            <Route path="/topic/:topicId" element={<TopicStudy />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const showSourceBtn = await screen.findByRole('button', { name: /Show Source/i });
    fireEvent.click(showSourceBtn);

    await waitFor(() => {
      expect(screen.getByLabelText(/Course source viewer/i)).toBeInTheDocument();
      // Auto-jumped to page 2 where "Virtual Memory" appears
      expect(screen.getByText(/Virtual Memory paging hardware/i)).toBeInTheDocument();
      expect(screen.getByRole('separator', { name: /Resize source and notes panes/i })).toBeInTheDocument();
    });

    desktopRender.unmount();

    // Mobile viewport (matchMedia -> false)
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/topic/t-vm']}>
          <Routes>
            <Route path="/topic/:topicId" element={<TopicStudy />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const mobileShowBtn = await screen.findByRole('button', { name: /Show Source/i });
    fireEvent.click(mobileShowBtn);

    await waitFor(() => {
      expect(screen.getByRole('tablist', { name: /Notes or Source view/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Notes' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Source \(1\)/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
    await waitFor(() => {
      expect(screen.getByText(/Virtual memory isolates process address spaces/i)).toBeInTheDocument();
    });
  });
});
