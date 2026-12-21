import React from 'react';
import { STUDIUM_OUTDATED_MESSAGE, type StudiumApiStatus } from '../../api/studium';
import { Banner } from '../../components';
import { useStudiumBadge } from '../../state/AppStateContext';
import { useAuth } from '../../state/AuthContext';

export interface StudiumGate {
  status: StudiumApiStatus;
  /** `null` while unknown */
  apiLevel: number | null;
  /**
   * Level 2 features (dry run, dismissing hints, "Manuell"): only with a
   * confirmed level 2 server, never while unknown.
   */
  level2: boolean;
  /** staff or superuser: numbering decisions and configuration (like the web UI) */
  isStaff: boolean;
}

/** API level gate and staff flag of the current session. */
export function useStudiumGate(): StudiumGate {
  const { studiumApiState } = useStudiumBadge();
  const { uiSettings } = useAuth();
  const user = uiSettings?.user;
  return {
    status: studiumApiState.status,
    apiLevel: studiumApiState.apiLevel,
    level2: studiumApiState.status === 'ok' && (studiumApiState.apiLevel ?? 0) >= 2,
    isStaff: !!(user?.is_staff || user?.is_superuser),
  };
}

/** Notice for servers below Studium API level 2 (`outdated` only, unknown is not outdated). */
export function ServerLevelBanner() {
  const { status } = useStudiumGate();
  if (status !== 'outdated') return null;
  return (
    <Banner
      tone="warn"
      title="Der Server ist älter als diese App – neue Funktionen sind ausgeblendet."
      message={STUDIUM_OUTDATED_MESSAGE}
    />
  );
}
