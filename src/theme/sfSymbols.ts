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

/** Mapping for a semantic name or alias, `null` for raw MCI names. */
export function resolveIcon(name: string): IconMapping | null {
  if (Object.prototype.hasOwnProperty.call(ICON_TABLE, name)) return ICON_TABLE[name];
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
