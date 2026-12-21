/**
 * Small stand-in for a Paperless server with invented documents, used by the
 * iPhone simulator runs (scripts/ios-sim.sh). Login: demo with
 * any password, only "falsch" is rejected (to test the error message).
 * Data lives in memory. Unknown endpoints answer 404 and are logged as
 * "NOT MOCKED", see mock-server.log in the results.
 *
 *   node scripts/ios-sim/mock-server.mjs   # http://localhost:8099
 */
import { createServer } from 'node:http';
import { crc32, deflateSync } from 'node:zlib';

const PORT = Number(process.env.MOCK_PORT ?? 8099);
const TOKEN = 'simulator-demo';
const DAY = 86_400_000;

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => new Date(Date.now() - n * DAY);
const at = (date, hour) => {
  const d = new Date(date);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

// --- data ------------------------------------------------------------------

const matching = { match: '', matching_algorithm: 0, is_insensitive: true, owner: 1, user_can_change: true };
const db = {
  tags: [
    { id: 1, name: 'Posteingang', color: '#0671e3', text_color: '#ffffff', is_inbox_tag: true, parent: null, children: [], ...matching },
    { id: 2, name: 'Steuer', color: '#e8590c', text_color: '#ffffff', is_inbox_tag: false, parent: null, children: [], ...matching },
    { id: 3, name: 'Mitschrift', color: '#2f9e44', text_color: '#ffffff', is_inbox_tag: false, parent: null, children: [], ...matching },
  ],
  correspondents: [
    { id: 1, name: 'Stadtwerke Musterstadt', ...matching },
    { id: 2, name: 'Beispiel Versicherung', ...matching },
    { id: 3, name: 'Modul Testkunde', ...matching },
  ],
  document_types: [
    { id: 1, name: 'Rechnung', ...matching },
    { id: 2, name: 'Vertrag', ...matching },
    { id: 3, name: 'Notiz', ...matching },
  ],
  storage_paths: [{ id: 1, name: 'Privat', path: 'privat/{{ title }}', ...matching }],
  custom_fields: [{ id: 1, name: 'Betrag', data_type: 'monetary', extra_data: { default_currency: 'EUR' } }],
  saved_views: [
    {
      id: 1, name: 'Alle Rechnungen', icon: null, show_on_dashboard: true, show_in_sidebar: true,
      sort_field: 'created', sort_reverse: true, filter_rules: [{ rule_type: 4, value: '1' }],
      page_size: 25, display_mode: null, display_fields: null, owner: 1, user_can_change: true,
    },
  ],
};

const makeDocument = (id, title, correspondent, document_type, tags, age) => ({
  id, title, correspondent, document_type, tags,
  storage_path: null,
  content: `${title}\nErfundenes Dokument für den Simulator.`,
  created: dateKey(daysAgo(age)),
  added: daysAgo(age).toISOString(),
  modified: daysAgo(age).toISOString(),
  mime_type: 'application/pdf',
  original_file_name: `${title}.pdf`,
  archived_file_name: null,
  archive_serial_number: null,
  checksum: `demo-${id}`,
  notes: [],
  custom_fields: [],
  page_count: 1,
  owner: 1,
  user_can_change: true,
  root_document: null,
  versions: [{ id, added: daysAgo(age).toISOString(), version_label: null, checksum: `demo-${id}`, is_root: true }],
});
let documents = [
  makeDocument(1, 'Stromrechnung', 1, 1, [1, 2], 1),
  makeDocument(2, 'Haftpflicht Vertrag', 2, 2, [], 3),
  makeDocument(3, 'TK-VL01 Einführung', 3, 3, [3], 7),
  makeDocument(4, 'Wasserabrechnung', 1, 1, [2], 20),
  makeDocument(5, 'Beitragsanpassung', 2, 1, [1], 32),
  makeDocument(6, 'Reiseunterlagen mit einem ziemlich langen Titel zum Prüfen von Umbrüchen', null, null, [], 60),
];
let trash = [];

const seriesRef = {
  id: 1, short_name: 'VL', code: 'VL', name: 'Vorlesung', kind: 'lecture', color: '#0671e3',
  correspondent: 3, correspondent_name: 'Modul Testkunde',
};
const series = [
  {
    ...seriesRef, title_codes: [], note_document_types: [3], note_tags: [], order: 0,
    rules: [{ id: 1, summary: 'Testkunde Vorlesung', weekday: null, start_time: null }],
    requires_document: true, start_number: 1, default_attendance: null, note_implies_present: true, assign_by: 'note',
  },
];
const makeEvent = (id, number, date, status, docs) => ({
  id, number, series: seriesRef, label: `VL ${pad(number)}`, summary: 'Testkunde Vorlesung',
  start: at(date, 10), end: at(date, 12), location: 'Hörsaal 1', all_day: false,
  frozen: false, cancelled: false, lecture_free: false, status, done: false,
  attendance: null, effective_attendance: docs.length ? 'present' : null,
  attendance_source: docs.length ? 'auto' : null, documents: docs, duplicate: false, index_pending: false,
});
const events = [
  makeEvent(1, 1, daysAgo(7), 'documented', [
    { id: 3, title: 'TK-VL01 Einführung', document_type: 3, created: dateKey(daysAgo(7)), is_note: true, part: '', hints: [], dismissed_hints: [] },
  ]),
  makeEvent(2, 2, daysAgo(1), 'gap', []),
  makeEvent(3, 3, new Date(), 'upcoming', []),
  makeEvent(4, 4, daysAgo(-7), 'upcoming', []),
];

// --- files -----------------------------------------------------------------

function png(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8); // 8 bit greyscale
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const inside = x > width * 0.12 && x < width * 0.88 && y > height * 0.1 && y < height * 0.8;
      raw[y * (width + 1) + 1 + x] = inside && y % 14 < 4 ? 150 : 255;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function pdf(title) {
  const text = title.replace(/[^\x20-\x7e]/g, '?').replace(/[()\\]/g, '');
  const stream = `BT /F1 20 Tf 60 760 Td (${text}) Tj 0 -40 Td /F1 12 Tf (Erfundenes Testdokument) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const thumbnail = png(300, 424);

// --- routes ----------------------------------------------------------------

const page = (items, query) => {
  const size = Number(query.get('page_size') ?? 25);
  const start = (Number(query.get('page') ?? 1) - 1) * size;
  return { count: items.length, next: null, previous: null, all: items.map((item) => item.id), results: items.slice(start, start + size) };
};

const numbers = (value) => (value ?? '').split(',').filter(Boolean).map(Number);

function filterDocuments(query) {
  let list = [...documents];
  const text = (query.get('query') ?? query.get('title_content') ?? query.get('search') ?? query.get('text') ?? query.get('title_search') ?? '')
    .replace(/[*"]/g, '').toLowerCase();
  if (text) list = list.filter((doc) => `${doc.title} ${doc.content}`.toLowerCase().includes(text));
  if (['1', 'true'].includes(query.get('is_in_inbox'))) list = list.filter((doc) => doc.tags.includes(1));
  const all = numbers(query.get('tags__id__all'));
  if (all.length) list = list.filter((doc) => all.every((id) => doc.tags.includes(id)));
  const any = numbers(query.get('tags__id__in'));
  if (any.length) list = list.filter((doc) => any.some((id) => doc.tags.includes(id)));
  for (const field of ['correspondent', 'document_type']) {
    const ids = numbers(query.get(`${field}__id__in`) ?? query.get(`${field}__id`));
    if (ids.length) list = list.filter((doc) => ids.includes(doc[field]));
  }
  const ids = numbers(query.get('id__in'));
  if (ids.length) list = list.filter((doc) => ids.includes(doc.id));
  const ordering = query.get('ordering') ?? '-created';
  const key = ordering.replace(/^-/, '');
  const direction = ordering.startsWith('-') ? -1 : 1;
  return list.sort((a, b) => direction * String(a[key] ?? '').localeCompare(String(b[key] ?? ''), 'de'));
}

const uiSettings = {
  user: { id: 1, username: 'demo', is_staff: true, is_superuser: true, groups: [], first_name: 'Demo', last_name: 'Konto' },
  settings: {},
  permissions: [],
};

const badge = (doc) => ({
  document: doc.id, event: doc.id === 3 ? 1 : null, label: doc.id === 3 ? 'VL 01' : null, number: doc.id === 3 ? 1 : null,
  series_code: doc.id === 3 ? 'VL' : null, problem: null, source: doc.id === 3 ? 'metadata' : null, hints: [], dismissed_hints: [],
});

/** Returns a JSON value, `{ file, type }`, or `undefined` when the endpoint is not mocked. */
function route(method, path, query, body) {
  if (path === '/api/ui_settings/') return method === 'GET' ? uiSettings : { success: true };
  if (path === '/api/statistics/') {
    const inbox = documents.filter((doc) => doc.tags.includes(1)).length;
    return { documents_total: documents.length, documents_inbox: inbox, inbox_tag: 1, inbox_tags: [1], tag_count: db.tags.length, correspondent_count: db.correspondents.length, document_type_count: db.document_types.length };
  }

  if (path === '/api/documents/' && method === 'GET') return page(filterDocuments(query), query);
  if (path === '/api/documents/next_asn/') return 1;
  let match = /^\/api\/documents\/(\d+)\/(?:(\w+)\/)?$/.exec(path);
  if (match) {
    const doc = documents.find((item) => item.id === Number(match[1]));
    if (!doc) return undefined;
    switch (match[2]) {
      case undefined:
        if (method === 'PATCH') Object.assign(doc, body, { modified: new Date().toISOString() });
        if (method === 'DELETE') {
          documents = documents.filter((item) => item !== doc);
          trash.push({ ...doc, deleted_at: new Date().toISOString() });
          return null;
        }
        return doc;
      case 'thumb': return { file: thumbnail, type: 'image/png' };
      case 'preview':
      case 'download': return { file: pdf(doc.title), type: 'application/pdf' };
      case 'metadata': return { original_mime_type: 'application/pdf', original_filename: doc.original_file_name, original_size: 1200, has_archive_version: false, original_metadata: [], barcodes: [] };
      case 'suggestions': return { tags: [], correspondents: [], document_types: [], storage_paths: [], dates: [] };
      case 'history': return [];
      case 'root': return { root_id: doc.id };
      case 'notes':
        if (method === 'POST') doc.notes.push({ id: Date.now(), note: body.note, created: new Date().toISOString(), user: uiSettings.user });
        if (method === 'DELETE') doc.notes = doc.notes.filter((note) => note.id !== Number(query.get('id')));
        return doc.notes;
      default: return undefined;
    }
  }

  match = /^\/api\/(\w+)\/(?:(\d+)\/)?$/.exec(path);
  if (match && Object.hasOwn(db, match[1])) {
    const list = db[match[1]];
    const field = { tags: 'tags', correspondents: 'correspondent', document_types: 'document_type', storage_paths: 'storage_path' }[match[1]];
    const counted = (item) => ({
      ...item,
      ...(field ? { document_count: documents.filter((doc) => [doc[field]].flat().includes(item.id)).length } : null),
    });
    if (!match[2]) {
      if (method === 'GET') return page(list.map(counted), query);
      const created = { ...matching, ...body, id: Math.max(0, ...list.map((item) => item.id)) + 1 };
      list.push(created);
      return created;
    }
    const item = list.find((entry) => entry.id === Number(match[2]));
    if (!item) return undefined;
    if (method === 'DELETE') {
      list.splice(list.indexOf(item), 1);
      return null;
    }
    return counted(Object.assign(item, body));
  }

  if (path === '/api/tasks/') return page([], query);
  if (path === '/api/tasks/status_counts/') return { all: 0, needs_attention: 0, in_progress: 0, completed: 0 };
  if (path === '/api/trash/') {
    if (method === 'GET') return page(trash, query);
    const ids = body.documents ?? trash.map((doc) => doc.id);
    if (body.action === 'restore') documents.push(...trash.filter((doc) => ids.includes(doc.id)));
    trash = trash.filter((doc) => !ids.includes(doc.id));
    return { result: 'OK', doc_ids: ids };
  }
  if (path === '/api/search/autocomplete/') return ['stromrechnung', 'vertrag'];
  if (path === '/api/search/') {
    const text = (query.get('query') ?? '').toLowerCase();
    const named = (list) => list.filter((item) => item.name.toLowerCase().includes(text));
    const found = documents.filter((doc) => doc.title.toLowerCase().includes(text));
    return { total: found.length, documents: found, ...Object.fromEntries(Object.entries(db).map(([key, list]) => [key, named(list)])) };
  }

  if (path === '/api/studium/meta/') return { api_level: 2 };
  if (path === '/api/studium/events/' || path === '/api/studium/calendar/') {
    const start = query.get('start') ?? '0000';
    const end = query.get('end') ?? '9999';
    let list = events.filter((event) => dateKey(new Date(event.start)) >= start && dateKey(new Date(event.start)) <= end);
    if (query.get('status')) list = list.filter((event) => event.status === query.get('status'));
    if (query.get('pending') || query.get('unmapped')) list = [];
    return path.endsWith('calendar/') ? { events: list, unassigned_documents: [] } : list;
  }
  match = /^\/api\/studium\/events\/(\d+)\/$/.exec(path);
  if (match) {
    const event = events.find((item) => item.id === Number(match[1]));
    return event && Object.assign(event, body);
  }
  if (path === '/api/studium/series/' && method === 'GET') return series;
  if (path === '/api/studium/assignments/') {
    const ids = numbers(query.get('documents'));
    return documents.filter((doc) => ids.includes(doc.id)).map(badge);
  }
  match = /^\/api\/studium\/documents\/(\d+)\/assignment\/$/.exec(path);
  if (match) {
    const assigned = match[1] === '3';
    return { document: Number(match[1]), event: assigned ? events[0] : null, source: assigned ? 'metadata' : null, part: '', problem: null, hints: [], dismissed_hints: [] };
  }
  if (['/api/studium/problems/', '/api/studium/assignments/manual/', '/api/studium/lecture_free_periods/'].includes(path) && method === 'GET') return [];
  if (path === '/api/studium/sync/') {
    const now = new Date().toISOString();
    return { last_attempt: now, last_success: now, last_error: '', event_count: events.length, unmapped: [], enabled: true };
  }
  return undefined;
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://localhost:${PORT}`);
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const send = (status, value, note = '') => {
    console.log(`${request.method} ${url.pathname}${url.search} -> ${status}${note}`);
    if (value?.file) {
      response.writeHead(status, { 'Content-Type': value.type, 'Content-Length': value.file.length });
      response.end(value.file);
      return;
    }
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(status === 204 ? undefined : JSON.stringify(value));
  };

  let body = {};
  if ((request.headers['content-type'] ?? '').includes('json')) {
    try {
      body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    } catch {
      send(400, { detail: 'Invalid JSON' });
      return;
    }
  }

  if (url.pathname === '/api/token/') {
    if (body.username === 'demo' && body.password !== 'falsch') send(200, { token: TOKEN });
    else send(400, { non_field_errors: ['Unable to log in with provided credentials.'] });
    return;
  }
  if (request.headers.authorization !== `Token ${TOKEN}`) {
    send(401, { detail: 'Authentication credentials were not provided.' });
    return;
  }
  const result = route(request.method, url.pathname, url.searchParams, body);
  if (result === undefined) send(404, { detail: 'Not found.' }, ' NOT MOCKED');
  else if (result === null) send(204);
  else send(200, result);
});

// no host: `localhost` may resolve to ::1 or 127.0.0.1
server.listen(PORT, () => console.log(`Mock Paperless on http://localhost:${PORT}, login demo / demo`));
