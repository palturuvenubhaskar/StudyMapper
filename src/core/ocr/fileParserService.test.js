import { describe, it, expect } from 'vitest';
import { extractPptxSlidesFromBuffer, extractSourceFromFile } from './fileParserService';

/**
 * Build a minimal valid uncompressed (STORE) ZIP buffer from `{ name, data }[]`
 * so we can test PPTX `ppt/slides/slide*.xml` extraction deterministically offline.
 */
function buildMockZipBuffer(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.data);

    const lh = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true); // local file header sig
    lhv.setUint16(4, 20, true);
    lhv.setUint16(8, 0, true); // method = 0 (stored)
    lhv.setUint32(18, dataBytes.length, true);
    lhv.setUint32(22, dataBytes.length, true);
    lhv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    lh.set(dataBytes, 30 + nameBytes.length);
    localParts.push(lh);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(cd.buffer);
    cdv.setUint32(0, 0x02014b50, true); // central dir sig
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(10, 0, true); // method = 0
    cdv.setUint32(20, dataBytes.length, true);
    cdv.setUint32(24, dataBytes.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += lh.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of cdParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out.buffer;
}

describe('PPTX slide extraction in fileParserService', () => {
  it('extracts and sorts PPTX slides numerically while preserving XML entities & paragraphs', async () => {
    const zipBuffer = buildMockZipBuffer([
      {
        name: 'ppt/slides/slide10.xml',
        data: '<p:sld><a:p><a:r><a:t>Summary &amp; Takeaways</a:t></a:r></a:p></p:sld>',
      },
      {
        name: 'ppt/slides/slide2.xml',
        data: '<p:sld><a:p><a:r><a:t>CPU Scheduling</a:t></a:r></a:p><a:p><a:r><a:t>Round Robin quantum</a:t></a:r></a:p></p:sld>',
      },
      {
        name: 'ppt/slides/slide1.xml',
        data: '<p:sld><a:p><a:r><a:t>Operating Systems Intro</a:t></a:r></a:p></p:sld>',
      },
    ]);

    const pages = await extractPptxSlidesFromBuffer(zipBuffer);
    expect(pages).toEqual([
      { page: 1, text: 'Operating Systems Intro' },
      { page: 2, text: 'CPU Scheduling\nRound Robin quantum' },
      { page: 10, text: 'Summary & Takeaways' },
    ]);

    const mockFile = {
      name: 'lecture.pptx',
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      arrayBuffer: async () => zipBuffer,
    };
    const extracted = await extractSourceFromFile(mockFile);
    expect(extracted.pages).toHaveLength(3);
    expect(extracted.fullText).toContain('--- Slide 2 ---');
    expect(extracted.fullText).toContain('Round Robin quantum');
  });
});
