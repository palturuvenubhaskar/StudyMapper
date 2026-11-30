import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../data/db';
import { saveSubjectSource } from '../../data/repository';
import {
  tokenize,
  chunkTextWithOverlap,
  chunkDocumentPages,
  rankChunksBM25,
  retrieveGroundedPassages,
  buildGroundedAIContext,
} from './aiContextHelper';

describe('Client-Side RAG: Chunking & BM25 Retrieval', () => {
  beforeEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  afterEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  it('splits long text into overlapping chunks and preserves page numbers', () => {
    const longPara = 'Belady anomaly occurs in FIFO page replacement when more frames cause more page faults. '.repeat(12);
    const chunks = chunkTextWithOverlap(longPara, { chunkSize: 300, overlap: 60 });
    expect(chunks.length).toBeGreaterThan(1);

    const docChunks = chunkDocumentPages({
      id: 'src-1',
      subject_id: 'sub-1',
      file_name: 'os-memory.pdf',
      pages_json: JSON.stringify([
        { page: 1, text: 'Course grading and prerequisites overview' },
        { page: 4, text: longPara },
      ]),
    });

    expect(docChunks[0].page).toBe(1);
    expect(docChunks[1].page).toBe(4);
    expect(docChunks[1].title).toBe('os-memory.pdf');
    expect(tokenize('Belady, FIFO (page)?')).toEqual(['belady', 'fifo', 'page']);
  });

  it('ranks relevant chunks above unrelated passages with BM25', () => {
    const chunks = [
      { id: 'c1', title: 'Lecture 1', page: 1, text: 'Syllabus dates, office hours, and grading rubric.' },
      { id: 'c2', title: 'Lecture 4', page: 4, text: 'Belady anomaly in FIFO page replacement increases page faults when adding frames.' },
      { id: 'c3', title: 'Lecture 6', page: 6, text: 'LRU page replacement uses stack property and avoids Belady anomaly.' },
    ];

    const results = rankChunksBM25('FIFO Belady anomaly page faults', chunks, { topK: 2 });
    expect(results).toHaveLength(2);
    expect(results[0].id).toBe('c2');
    expect(results[0].score).toBeGreaterThan(results[1].score);

    expect(rankChunksBM25('unrelated quantum entanglement', chunks)).toEqual([]);
  });

  it('filters retrieval across topic, subject, and all-courses scopes and injects citation rules', async () => {
    await db.subjects.bulkAdd([
      { id: 'sub-os', title: 'Operating Systems', created_at: '2026-01-01T00:00:00Z' },
      { id: 'sub-db', title: 'DBMS', created_at: '2026-01-02T00:00:00Z' },
    ]);
    await db.units.bulkAdd([
      { id: 'u-os', subject_id: 'sub-os', title: 'Memory', order_index: 0 },
      { id: 'u-db', subject_id: 'sub-db', title: 'Indexing', order_index: 0 },
    ]);
    await db.topics.bulkAdd([
      { id: 't-vm', unit_id: 'u-os', title: 'Virtual Memory', order_index: 0, has_content: 1 },
      { id: 't-btree', unit_id: 'u-db', title: 'B+ Trees', order_index: 0, has_content: 1 },
    ]);
    await db.topic_contents.add({
      id: 'tc-vm',
      topic_id: 't-vm',
      is_latest: 1,
      generated_json: JSON.stringify({
        introduction: 'Virtual memory maps logical addresses to physical page frames.',
      }),
    });

    await saveSubjectSource('sub-os', {
      fileName: 'os-slides.pdf',
      mimeType: 'application/pdf',
      pages: [
        { page: 4, text: 'Translation Lookaside Buffer (TLB) caches recent virtual-to-physical translations.' },
      ],
    });
    await saveSubjectSource('sub-db', {
      fileName: 'dbms-book.pdf',
      mimeType: 'application/pdf',
      pages: [
        { page: 9, text: 'Two-phase locking (2PL) guarantees serializability in database transactions.' },
      ],
    });

    // Topic scope sees topic_contents for t-vm
    const topicHits = await retrieveGroundedPassages({
      query: 'physical page frames',
      scope: 'topic',
      location: { pathname: '/topic/t-vm' },
    });
    expect(topicHits[0].kind).toBe('topic');

    // Subject scope does NOT leak DBMS chunks
    const subjectHits = await retrieveGroundedPassages({
      query: 'Two-phase locking serializability',
      scope: 'subject',
      location: { pathname: '/topic/t-vm' },
    });
    expect(subjectHits).toEqual([]);

    // Subject scope DOES find os-slides page 4
    const tlbGrounded = await buildGroundedAIContext(
      { pathname: '/topic/t-vm' },
      { query: 'How does the TLB work?', scope: 'subject' },
    );
    expect(tlbGrounded.retrievedPassages[0].page).toBe(4);
    expect(tlbGrounded.contextText).toContain('[Source: os-slides.pdf, Page 4]');
    expect(tlbGrounded.contextText).toContain('CITATION RULE');

    // All-courses scope finds DBMS source while on OS topic
    const allHits = await retrieveGroundedPassages({
      query: 'Two-phase locking serializability',
      scope: 'all',
      location: { pathname: '/topic/t-vm' },
    });
    expect(allHits[0].title).toBe('dbms-book.pdf');
    expect(allHits[0].page).toBe(9);
  });
});
