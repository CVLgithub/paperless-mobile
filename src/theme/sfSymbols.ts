/**
 * Semantic icon names -> SF Symbol (iOS) + MaterialCommunityIcons fallback
 * (Android, web, iOS without the symbol).
 *
 * Components use the semantic names (`<Icon name="studium" />`). Raw
 * MaterialCommunityIcons names keep working (fallback only), and the Bootstrap
 * icon names the ported Studium helpers return (`statusIcon()`,
 * `attendanceIcon()`) are mapped as aliases.
 */
export interface IconMapping {
  sf: string;
  /** filled SF variant for selected states, if any */
  sfFill?: string;
  mci: string;
}

export const ICONS = {
  // --- navigation ---------------------------------------------------------------
  home: { sf: 'house', sfFill: 'house.fill', mci: 'home-outline' },
  documents: { sf: 'doc.on.doc', sfFill: 'doc.on.doc.fill', mci: 'file-document-multiple-outline' },
  document: { sf: 'doc.text', sfFill: 'doc.text.fill', mci: 'file-document-outline' },
  studium: { sf: 'graduationcap', sfFill: 'graduationcap.fill', mci: 'school-outline' },
  archive: { sf: 'archivebox', sfFill: 'archivebox.fill', mci: 'archive-outline' },
  search: { sf: 'magnifyingglass', mci: 'magnify' },
  settings: { sf: 'gearshape', sfFill: 'gearshape.fill', mci: 'cog-outline' },

  // --- documents & taxonomy -------------------------------------------------------
  inbox: { sf: 'tray', sfFill: 'tray.fill', mci: 'inbox-outline' },
  tag: { sf: 'tag', sfFill: 'tag.fill', mci: 'tag-outline' },
  correspondent: { sf: 'person.crop.circle', sfFill: 'person.crop.circle.fill', mci: 'account-circle-outline' },
  documentType: { sf: 'doc.richtext', mci: 'file-document-edit-outline' },
  storagePath: { sf: 'folder', sfFill: 'folder.fill', mci: 'folder-outline' },
  customField: { sf: 'list.bullet.rectangle', mci: 'form-textbox' },
  savedView: { sf: 'line.3.horizontal.decrease.circle', mci: 'filter-variant' },
  versions: { sf: 'square.stack.3d.up', sfFill: 'square.stack.3d.up.fill', mci: 'layers-outline' },
  versionInbox: { sf: 'clock.badge', mci: 'layers-plus' },
  note: { sf: 'note.text', mci: 'note-text-outline' },
  notes: { sf: 'text.bubble', mci: 'comment-text-outline' },
  history: { sf: 'clock.arrow.circlepath', mci: 'history' },
  metadata: { sf: 'info.circle', mci: 'information-outline' },
  pdf: { sf: 'doc.richtext', mci: 'file-pdf-box' },
  page: { sf: 'doc', mci: 'file-outline' },
  pages: { sf: 'doc.on.doc', mci: 'file-multiple-outline' },
  asn: { sf: 'number', mci: 'pound' },
  trash: { sf: 'trash', sfFill: 'trash.fill', mci: 'trash-can-outline' },
  tasks: { sf: 'checklist', mci: 'format-list-checks' },
  statistics: { sf: 'chart.bar', mci: 'chart-bar' },
  duplicate: { sf: 'plus.square.on.square', mci: 'content-duplicate' },

  // --- actions ------------------------------------------------------------------------
  upload: { sf: 'arrow.up.doc', sfFill: 'arrow.up.doc.fill', mci: 'file-upload-outline' },
  camera: { sf: 'camera', sfFill: 'camera.fill', mci: 'camera-outline' },
  photo: { sf: 'photo.on.rectangle', mci: 'image-multiple-outline' },
  scan: { sf: 'doc.viewfinder', mci: 'scan-helper' },
  file: { sf: 'folder', mci: 'folder-open-outline' },
  merge: { sf: 'arrow.triangle.merge', mci: 'call-merge' },
  share: { sf: 'square.and.arrow.up', mci: 'share-variant-outline' },
  download: { sf: 'arrow.down.circle', mci: 'download-outline' },
  open: { sf: 'arrow.up.right.square', mci: 'open-in-new' },
  fullscreen: { sf: 'arrow.up.left.and.arrow.down.right', mci: 'arrow-expand' },
  exitFullscreen: { sf: 'arrow.down.right.and.arrow.up.left', mci: 'arrow-collapse' },
  copy: { sf: 'doc.on.clipboard', mci: 'content-copy' },
  edit: { sf: 'pencil', mci: 'pencil-outline' },
  delete: { sf: 'trash', mci: 'trash-can-outline' },
  restore: { sf: 'arrow.uturn.backward', mci: 'restore' },
  rotate: { sf: 'rotate.right', mci: 'rotate-right' },
  reprocess: { sf: 'arrow.clockwise', mci: 'refresh' },
  refresh: { sf: 'arrow.clockwise', mci: 'refresh' },
  sync: { sf: 'arrow.triangle.2.circlepath', mci: 'sync' },
  add: { sf: 'plus', mci: 'plus' },
  remove: { sf: 'minus', mci: 'minus' },
  close: { sf: 'xmark', mci: 'close' },
  check: { sf: 'checkmark', mci: 'check' },
  checkCircle: { sf: 'checkmark.circle.fill', mci: 'check-circle' },
  select: { sf: 'checkmark.circle', sfFill: 'checkmark.circle.fill', mci: 'checkbox-marked-circle-outline' },
  unselected: { sf: 'circle', mci: 'checkbox-blank-circle-outline' },
  selectAll: { sf: 'checklist.checked', mci: 'checkbox-multiple-marked-outline' },
  filter: { sf: 'line.3.horizontal.decrease', mci: 'filter-variant' },
  sort: { sf: 'arrow.up.arrow.down', mci: 'sort' },
  more: { sf: 'ellipsis', mci: 'dots-horizontal' },
  moreCircle: { sf: 'ellipsis.circle', mci: 'dots-horizontal-circle-outline' },
  star: { sf: 'star', sfFill: 'star.fill', mci: 'star-outline' },
  link: { sf: 'link', mci: 'link-variant' },
  grid: { sf: 'square.grid.2x2', mci: 'view-grid-outline' },
  list: { sf: 'list.bullet', mci: 'format-list-bulleted' },

  // --- chevrons -----------------------------------------------------------------------
  chevronRight: { sf: 'chevron.right', mci: 'chevron-right' },
  chevronLeft: { sf: 'chevron.left', mci: 'chevron-left' },
  chevronDown: { sf: 'chevron.down', mci: 'chevron-down' },
  chevronUp: { sf: 'chevron.up', mci: 'chevron-up' },
  /** pop-up button (a menu that picks one of several values) */
  selector: { sf: 'chevron.up.chevron.down', mci: 'unfold-more-horizontal' },

  // --- status -------------------------------------------------------------------------
  info: { sf: 'info.circle', mci: 'information-outline' },
  warning: { sf: 'exclamationmark.triangle.fill', mci: 'alert' },
  error: { sf: 'exclamationmark.circle.fill', mci: 'alert-circle' },
  success: { sf: 'checkmark.circle.fill', mci: 'check-circle' },
  hint: { sf: 'lightbulb', mci: 'lightbulb-outline' },
  clock: { sf: 'clock', mci: 'clock-outline' },
  hourglass: { sf: 'hourglass', mci: 'timer-sand' },
  dot: { sf: 'circle.fill', mci: 'circle' },

  // --- Studium ------------------------------------------------------------------------
  calendar: { sf: 'calendar', mci: 'calendar-blank-outline' },
  calendarEvent: { sf: 'calendar.badge.clock', mci: 'calendar-clock' },
  calendarWeek: { sf: 'calendar.day.timeline.left', mci: 'calendar-week' },
  series: { sf: 'square.stack', mci: 'layers-triple-outline' },
  lectureFree: { sf: 'sun.max', mci: 'white-balance-sunny' },
  gap: { sf: 'exclamationmark.triangle.fill', mci: 'alert' },
  documented: { sf: 'checkmark.circle.fill', mci: 'check-circle' },
  cancelled: { sf: 'slash.circle', mci: 'cancel' },
  pending: { sf: 'questionmark.circle', mci: 'help-circle-outline' },
  oneOff: { sf: 'calendar', mci: 'calendar-outline' },
  present: { sf: 'person.fill.checkmark', mci: 'account-check' },
  absent: { sf: 'person.fill.xmark', mci: 'account-remove' },
  excused: { sf: 'info.circle', mci: 'information-outline' },
  madeUp: { sf: 'arrow.counterclockwise', mci: 'restore' },
  manual: { sf: 'hand.point.up.left', mci: 'hand-pointing-up' },
  assign: { sf: 'link.badge.plus', mci: 'link-plus' },
  problems: { sf: 'exclamationmark.bubble', mci: 'message-alert-outline' },

  // --- account & server -----------------------------------------------------------------
  server: { sf: 'server.rack', mci: 'server' },
  user: { sf: 'person', mci: 'account-outline' },
  lock: { sf: 'lock', mci: 'lock-outline' },
  key: { sf: 'key', mci: 'key-outline' },
  shield: { sf: 'lock.shield', mci: 'shield-lock-outline' },
  logout: { sf: 'rectangle.portrait.and.arrow.right', mci: 'logout' },
  globe: { sf: 'globe', mci: 'web' },
  eye: { sf: 'eye', mci: 'eye-outline' },
  eyeSlash: { sf: 'eye.slash', mci: 'eye-off-outline' },
} satisfies Record<string, IconMapping>;

export type IconName = keyof typeof ICONS;

/** Bootstrap icon names used by the web UI and the ported helpers. */
const ALIASES: Record<string, IconName> = {
  'check-circle-fill': 'documented',
  'exclamation-triangle-fill': 'gap',
  'slash-circle': 'cancelled',
  'calendar-event': 'oneOff',
  'question-circle': 'pending',
  'person-check': 'present',
  'person-x': 'absent',
  'info-circle': 'excused',
  'arrow-counterclockwise': 'madeUp',
};

const ICON_TABLE = ICONS as Record<string, IconMapping>;

export interface SavedViewIconOption extends IconMapping {
  /** Bootstrap icon name stored in `SavedView.icon` */
  id: string;
  /** German name (accessibility label of the picker) */
  label: string;
}

/** Saved views without an icon (or with one this app doesn't know) show this one. */
export const DEFAULT_SAVED_VIEW_ICON = 'funnel';

/**
 * Icons a saved view can carry: `SavedView.Icon` in the backend and
 * `SAVED_VIEW_ICONS` in the web UI, same ids and order. SF Symbols newer than
 * SF Symbols 5 (iOS 17): `checkmark.seal.text.page`, `wallet.bifold`, `receipt`.
 */
export const SAVED_VIEW_ICONS: readonly SavedViewIconOption[] = [
  { id: 'archive', label: 'Archiv', sf: 'archivebox', mci: 'archive-outline' },
  { id: 'bank', label: 'Bank', sf: 'building.columns', mci: 'bank-outline' },
  { id: 'basket', label: 'Korb', sf: 'basket', mci: 'basket-outline' },
  { id: 'bell', label: 'Glocke', sf: 'bell', mci: 'bell-outline' },
  { id: 'bookmark', label: 'Lesezeichen', sf: 'bookmark', mci: 'bookmark-outline' },
  { id: 'boxes', label: 'Kisten', sf: 'shippingbox', mci: 'package-variant-closed' },
  { id: 'briefcase', label: 'Aktentasche', sf: 'briefcase', mci: 'briefcase-outline' },
  { id: 'building', label: 'Gebäude', sf: 'building.2', mci: 'office-building-outline' },
  { id: 'calculator', label: 'Rechner', sf: 'plus.forwardslash.minus', mci: 'calculator-variant-outline' },
  { id: 'calendar', label: 'Kalender', sf: 'calendar', mci: 'calendar-blank-outline' },
  { id: 'camera', label: 'Kamera', sf: 'camera', mci: 'camera-outline' },
  { id: 'card-checklist', label: 'Checkliste', sf: 'list.bullet.clipboard', mci: 'clipboard-list-outline' },
  { id: 'cash', label: 'Bargeld', sf: 'banknote', mci: 'cash' },
  { id: 'chat-left-text', label: 'Nachricht', sf: 'text.bubble', mci: 'message-text-outline' },
  { id: 'check-circle', label: 'Erledigt', sf: 'checkmark.circle', mci: 'check-circle-outline' },
  { id: 'clipboard', label: 'Klemmbrett', sf: 'clipboard', mci: 'clipboard-outline' },
  { id: 'clock-history', label: 'Verlauf', sf: 'clock.arrow.circlepath', mci: 'history' },
  { id: 'credit-card', label: 'Kreditkarte', sf: 'creditcard', mci: 'credit-card-outline' },
  { id: 'download', label: 'Download', sf: 'tray.and.arrow.down', mci: 'tray-arrow-down' },
  { id: 'envelope', label: 'Brief', sf: 'envelope', mci: 'email-outline' },
  { id: 'exclamation-triangle', label: 'Warnung', sf: 'exclamationmark.triangle', mci: 'alert-outline' },
  { id: 'file-earmark', label: 'Datei', sf: 'doc', mci: 'file-outline' },
  { id: 'file-earmark-check', label: 'Geprüfte Datei', sf: 'checkmark.seal.text.page', mci: 'file-check-outline' },
  { id: 'file-earmark-lock', label: 'Gesperrte Datei', sf: 'lock.doc', mci: 'file-lock-outline' },
  { id: 'file-earmark-medical', label: 'Medizinische Datei', sf: 'cross.case', mci: 'medical-bag' },
  { id: 'file-earmark-person', label: 'Personendatei', sf: 'person.text.rectangle', mci: 'file-account-outline' },
  { id: 'file-earmark-spreadsheet', label: 'Tabelle', sf: 'tablecells', mci: 'file-table-outline' },
  { id: 'file-text', label: 'Textdatei', sf: 'doc.text', mci: 'file-document-outline' },
  { id: 'files', label: 'Dateien', sf: 'doc.on.doc', mci: 'file-multiple-outline' },
  { id: 'folder', label: 'Ordner', sf: 'folder', mci: 'folder-outline' },
  { id: 'funnel', label: 'Filter', sf: 'line.3.horizontal.decrease.circle', mci: 'filter-variant' },
  { id: 'gear', label: 'Zahnrad', sf: 'gearshape', mci: 'cog-outline' },
  { id: 'globe2', label: 'Globus', sf: 'globe', mci: 'web' },
  { id: 'hash', label: 'Raute', sf: 'number', mci: 'pound' },
  { id: 'heart', label: 'Herz', sf: 'heart', mci: 'heart-outline' },
  { id: 'house', label: 'Haus', sf: 'house', mci: 'home-outline' },
  { id: 'inbox', label: 'Posteingang', sf: 'tray', mci: 'inbox-outline' },
  { id: 'journals', label: 'Hefte', sf: 'books.vertical', mci: 'notebook-multiple' },
  { id: 'list-task', label: 'Aufgabenliste', sf: 'checklist', mci: 'format-list-checks' },
  { id: 'newspaper', label: 'Zeitung', sf: 'newspaper', mci: 'newspaper-variant-outline' },
  { id: 'paperclip', label: 'Anhang', sf: 'paperclip', mci: 'paperclip' },
  { id: 'people', label: 'Personen', sf: 'person.2', mci: 'account-multiple-outline' },
  { id: 'person', label: 'Person', sf: 'person', mci: 'account-outline' },
  { id: 'printer', label: 'Drucker', sf: 'printer', mci: 'printer-outline' },
  { id: 'receipt', label: 'Quittung', sf: 'receipt', mci: 'receipt-text-outline' },
  { id: 'safe', label: 'Tresor', sf: 'lock.square', mci: 'safe-square-outline' },
  { id: 'search', label: 'Suche', sf: 'magnifyingglass', mci: 'magnify' },
  { id: 'send', label: 'Senden', sf: 'paperplane', mci: 'send-outline' },
  { id: 'shop', label: 'Laden', sf: 'storefront', mci: 'storefront-outline' },
  { id: 'stack', label: 'Stapel', sf: 'square.3.layers.3d', mci: 'layers-outline' },
  { id: 'stars', label: 'Sterne', sf: 'sparkles', mci: 'star-four-points-outline' },
  { id: 'tag', label: 'Tag', sf: 'tag', mci: 'tag-outline' },
  { id: 'tags', label: 'Tags', sf: 'tag.square', mci: 'tag-multiple-outline' },
  { id: 'telephone', label: 'Telefon', sf: 'phone', mci: 'phone-outline' },
  { id: 'truck', label: 'Lieferwagen', sf: 'truck.box', mci: 'truck-outline' },
  { id: 'upc-scan', label: 'Barcode', sf: 'barcode.viewfinder', mci: 'barcode-scan' },
  { id: 'wallet2', label: 'Geldbörse', sf: 'wallet.bifold', mci: 'wallet-outline' },
];

const SAVED_VIEW_PREFIX = 'savedView:';
const SAVED_VIEW_ICON_TABLE = new Map(SAVED_VIEW_ICONS.map((option) => [option.id, option]));

/** Whether this app knows the saved view icon `id`. */
export function isSavedViewIcon(id: string | null | undefined): id is string {
  return Boolean(id && SAVED_VIEW_ICON_TABLE.has(id));
}

/** `<Icon name>` for a saved view's `icon` field; unknown or missing icons fall back to the funnel. */
export function savedViewIconName(icon: string | null | undefined): string {
  return SAVED_VIEW_PREFIX + (isSavedViewIcon(icon) ? icon : DEFAULT_SAVED_VIEW_ICON);
}

/** Mapping for a semantic name, alias or `savedViewIconName()`, `null` for raw MCI names. */
export function resolveIcon(name: string): IconMapping | null {
  if (Object.prototype.hasOwnProperty.call(ICON_TABLE, name)) return ICON_TABLE[name];
  if (name.startsWith(SAVED_VIEW_PREFIX)) return SAVED_VIEW_ICON_TABLE.get(name.slice(SAVED_VIEW_PREFIX.length)) ?? null;
  const alias = ALIASES[name];
  return alias ? ICON_TABLE[alias] : null;
}

/** SF Symbol for a semantic name (filled variant when `filled` and available). */
export function resolveSfSymbol(name: string, filled = false): string | null {
  const mapping = resolveIcon(name);
  if (!mapping) return null;
  return filled && mapping.sfFill ? mapping.sfFill : mapping.sf;
}

/** MaterialCommunityIcons name: the mapping's fallback or the raw name itself. */
export function resolveMciName(name: string): string {
  return resolveIcon(name)?.mci ?? name.replace(/^mdi:/i, '');
}
