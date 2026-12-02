import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { useMainPaneCompact } from './useMainPaneCompact';

function Probe({ maxWidth = 900 }) {
  const isCompact = useMainPaneCompact(maxWidth);
  return <div data-testid="compact-state">{isCompact ? 'compact' : 'wide'}</div>;
}

describe('useMainPaneCompact', () => {
  const originalResizeObserver = globalThis.ResizeObserver;
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
    document.body.innerHTML = '';
  });

  it('tracks #main-content width changes via ResizeObserver when AI Assistant opens', () => {
    let observerCallback = null;
    globalThis.ResizeObserver = class MockResizeObserver {
      constructor(cb) {
        observerCallback = cb;
      }
      observe() {}
      disconnect() {}
    };

    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1440,
    });

    const mainEl = document.createElement('main');
    mainEl.id = 'main-content';
    Object.defineProperty(mainEl, 'clientWidth', { configurable: true, value: 1120 });
    document.body.appendChild(mainEl);

    render(<Probe maxWidth={900} />);
    expect(screen.getByTestId('compact-state')).toHaveTextContent('wide');

    // Simulate AI Assistant opening and narrowing #main-content to 620px while window remains 1440px
    act(() => {
      observerCallback([{ contentRect: { width: 620 } }]);
    });
    expect(screen.getByTestId('compact-state')).toHaveTextContent('compact');

    // Simulate AI Assistant closing back to 1120px
    act(() => {
      observerCallback([{ contentRect: { width: 1120 } }]);
    });
    expect(screen.getByTestId('compact-state')).toHaveTextContent('wide');
  });
});
