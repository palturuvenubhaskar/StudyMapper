import { createContext, useContext, useCallback } from 'react';

export const NavigationStateContext = createContext(null);

/**
 * Hook for any page to persist its component state across navigations.
 */
export function usePageState(pageKey) {
  const context = useContext(NavigationStateContext);
  if (!context) {
    throw new Error('usePageState must be used within NavigationStateProvider');
  }

  const loadState = useCallback(() => context.getState(pageKey), [context, pageKey]);
  const saveState = useCallback((state) => context.setState(pageKey, state), [context, pageKey]);
  const clearSavedState = useCallback(() => context.clearState(pageKey), [context, pageKey]);

  return { saveState, loadState, clearSavedState };
}

// Backward-compatible alias for Placement
export const usePlacementState = usePageState;
