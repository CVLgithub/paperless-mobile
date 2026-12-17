/// <reference types="node" />
import { describe, it } from 'node:test';
import { expect } from '../../testing/expect';
import { FileCacheIndex, normalizeExtension, previewCacheFilename } from '../fileCacheIndex';

describe('fileCacheIndex', () => {
  it('generates isolated filenames across accounts, versions, modes, and revisions', () => {
    const base = previewCacheFilename('https://paperless.pi|alice', 42, {
      versionId: null,
      original: false,
      revision: '2026-12-01T10:00:00Z',
      extension: 'pdf',
    });
    const sameAgain = previewCacheFilename('https://paperless.pi|alice', 42, {
      versionId: null,
      original: false,
      revision: '2026-12-01T10:00:00Z',
      extension: 'pdf',
    });
    const otherUser = previewCacheFilename('https://paperless.pi|bob', 42, {
      versionId: null,
      original: false,
      revision: '2026-12-01T10:00:00Z',
      extension: 'pdf',
    });
    const otherVersion = previewCacheFilename('https://paperless.pi|alice', 42, {
      versionId: 99,
      original: false,
      revision: '2026-12-01T10:00:00Z',
      extension: 'pdf',
    });
    const originalMode = previewCacheFilename('https://paperless.pi|alice', 42, {
      versionId: null,
      original: true,
      revision: '2026-12-01T10:00:00Z',
      extension: 'Scan.PNG',
    });
    const newRevision = previewCacheFilename('https://paperless.pi|alice', 42, {
      versionId: null,
      original: false,
      revision: '2026-12-02T12:30:00Z',
      extension: 'pdf',
    });

    expect(base).toBe(sameAgain);
    expect(base === otherUser).toBe(false);
    expect(base === otherVersion).toBe(false);
    expect(base === originalMode).toBe(false);
    expect(base === newRevision).toBe(false);
    expect(originalMode.endsWith('.png')).toBe(true);
    expect(normalizeExtension('archive.PDF')).toBe('pdf');
    expect(normalizeExtension('noext')).toBe('noext');
    expect(normalizeExtension('weird/../../ext!')).toBe('ext');
  });

  it('evicts least-recently-used entries when exceeding maxFiles or maxBytes', () => {
    let clock = 100;
    const index = new FileCacheIndex({ maxFiles: 3, maxBytes: 1_000, now: () => (clock += 10) });

    expect(index.put('a.pdf', 'file:///a.pdf', 400)).toEqual([]);
    expect(index.put('b.pdf', 'file:///b.pdf', 400)).toEqual([]);
    // Touch a.pdf so b.pdf becomes least-recently-used
    expect(index.touch('a.pdf')?.uri).toBe('file:///a.pdf');

    // Adding c.pdf (400B) pushes total to 1200B > 1000B -> evicts b.pdf
    const evicted1 = index.put('c.pdf', 'file:///c.pdf', 400);
    expect(evicted1.map((e) => e.filename)).toEqual(['b.pdf']);
    expect(index.totalBytes).toBe(800);
    expect(index.count).toBe(2);

    // Adding d.pdf (100B) and e.pdf (100B) hits maxFiles=3 -> evicts a.pdf
    expect(index.put('d.pdf', 'file:///d.pdf', 100)).toEqual([]);
    const evicted2 = index.put('e.pdf', 'file:///e.pdf', 100);
    expect(evicted2.map((e) => e.filename)).toEqual(['a.pdf']);
    expect(index.count).toBe(3);
    expect(index.totalBytes).toBe(600);
  });

  it('never evicts the newly inserted file even if it alone exceeds maxBytes', () => {
    const index = new FileCacheIndex({ maxFiles: 5, maxBytes: 500 });
    index.put('small.pdf', 'file:///small.pdf', 200);
    const evicted = index.put('huge.pdf', 'file:///huge.pdf', 1_200);
    expect(evicted.map((e) => e.filename)).toEqual(['small.pdf']);
    expect(index.has('huge.pdf')).toBe(true);
    expect(index.count).toBe(1);
    expect(index.totalBytes).toBe(1_200);
  });

  it('hydrates from disk ordered by lastAccessedAt and trims overflow immediately', () => {
    const index = new FileCacheIndex({ maxFiles: 2, maxBytes: 10_000 });
    const evicted = index.hydrate([
      { filename: 'new.pdf', uri: 'file:///new.pdf', sizeBytes: 100, lastAccessedAt: 300 },
      { filename: 'old.pdf', uri: 'file:///old.pdf', sizeBytes: 100, lastAccessedAt: 100 },
      { filename: 'mid.pdf', uri: 'file:///mid.pdf', sizeBytes: 100, lastAccessedAt: 200 },
    ]);
    expect(evicted.map((e) => e.filename)).toEqual(['old.pdf']);
    expect(index.has('old.pdf')).toBe(false);
    expect(index.has('mid.pdf')).toBe(true);
    expect(index.has('new.pdf')).toBe(true);

    const cleared = index.clear();
    expect(cleared.length).toBe(2);
    expect(index.count).toBe(0);
    expect(index.totalBytes).toBe(0);
  });
});
