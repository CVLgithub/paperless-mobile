import type { MenuAction as NativeMenuAction } from '@expo/ui/community/menu';

/** What the menu tree needs of an `ActionMenu` entry. */
export interface MenuEntry {
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  /** set (true or false) for choices: they form one group and show a checkmark when true */
  checked?: boolean;
  /** semantic icon name, resolved by `symbolFor` */
  icon?: string;
}

type EntryGroup = 'plain' | 'choice' | 'destructive';

function groupOf(entry: MenuEntry): EntryGroup {
  if (entry.destructive) return 'destructive';
  return entry.checked === undefined ? 'plain' : 'choice';
}

/** Runs of entries of the same kind (plain, choice, destructive), in order: the separators of a menu. */
export function groupMenuEntries<T extends MenuEntry>(entries: T[]): T[][] {
  const groups: T[][] = [];
  entries.forEach((entry, i) => {
    if (i === 0 || groupOf(entry) !== groupOf(entries[i - 1])) groups.push([]);
    groups[groups.length - 1].push(entry);
  });
  return groups;
}

/**
 * Action tree for `@expo/ui/community/menu`: every group is an inline section
 * (separators on iOS, groups on Android), `header` is the title of the first
 * one. Action ids are the entries' indices.
 */
export function buildNativeMenu(
  entries: MenuEntry[],
  header: string | undefined,
  symbolFor: (icon: string) => string | null,
): NativeMenuAction[] {
  const toNative = (entry: MenuEntry): NativeMenuAction => {
    const symbol = entry.icon ? symbolFor(entry.icon) : null;
    return {
      id: String(entries.indexOf(entry)),
      title: entry.label,
      // SF Symbol names come from the app's own icon table
      image: (symbol ?? undefined) as NativeMenuAction['image'],
      state: entry.checked === undefined ? undefined : entry.checked ? 'on' : 'off',
      attributes: { destructive: entry.destructive, disabled: entry.disabled },
    };
  };
  const groups = groupMenuEntries(entries);
  if (groups.length === 1 && !header) return entries.map(toNative);
  return groups.map((group, i) => ({
    id: `group-${i}`,
    title: i === 0 && header ? header : '',
    displayInline: true,
    subactions: group.map(toNative),
  }));
}
