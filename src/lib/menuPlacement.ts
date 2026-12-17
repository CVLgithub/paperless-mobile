/** Window rect (`measureInWindow`) of the control that opened a menu. */
export interface MenuAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MenuPlacement {
  left: number;
  top: number;
  /** the card scrolls when its natural height is larger */
  maxHeight: number;
  /** corner the card grows from (the one next to the button) */
  originX: 'left' | 'right';
  originY: 'top' | 'bottom';
}

/** distance between the menu and its button */
export const MENU_GAP = 8;
/** minimum distance to the screen edges and safe areas */
export const MENU_EDGE = 8;

/**
 * Where an anchored pull-down menu goes, like the iOS menus of "…" buttons:
 * under the button when it fits, else above it, else on the larger side
 * (scrolling). Horizontally it lines up with the button's outer edge (right
 * edge for buttons in the right half) and stays on screen.
 */
export function placeMenu(
  anchor: MenuAnchor,
  menu: { width: number; height: number },
  screen: { width: number; height: number; safeTop: number; safeBottom: number },
): MenuPlacement {
  const alignRight = anchor.x + anchor.width / 2 > screen.width / 2;
  const wanted = alignRight ? anchor.x + anchor.width - menu.width : anchor.x;
  const left = Math.min(Math.max(wanted, MENU_EDGE), Math.max(MENU_EDGE, screen.width - MENU_EDGE - menu.width));
  const originX = alignRight ? 'right' : 'left';

  const below = Math.max(0, screen.height - screen.safeBottom - MENU_EDGE - (anchor.y + anchor.height + MENU_GAP));
  const above = Math.max(0, anchor.y - MENU_GAP - screen.safeTop - MENU_EDGE);
  if (menu.height <= below || below >= above) {
    return { left, top: anchor.y + anchor.height + MENU_GAP, maxHeight: below, originX, originY: 'top' };
  }
  const height = Math.min(menu.height, above);
  return { left, top: anchor.y - MENU_GAP - height, maxHeight: above, originX, originY: 'bottom' };
}
