import { createContext, useContext } from 'react';

/**
 * True below a surface that is already glass (system sheets on iOS 26).
 * Content surfaces such as `InsetList` stay solid there instead of stacking
 * glass on glass.
 */
const OnGlassContext = createContext(false);

export const OnGlassProvider = OnGlassContext.Provider;

export function useOnGlass(): boolean {
  return useContext(OnGlassContext);
}
