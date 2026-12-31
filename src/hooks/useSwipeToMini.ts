import { useRef, type PointerEvent } from 'react';
import { isSwipeToMini } from '../utils/swipeToMini';

export function useSwipeToMini(onMinimize?: () => void, onMovement?: () => void) {
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const lastSwipe = useRef<number | undefined>(undefined);

  return {
    wasSwipe: () => lastSwipe.current !== undefined && performance.now() - lastSwipe.current < 300,
    handlers: {
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        if (!onMinimize || !event.isPrimary || event.button !== 0) return;
        if ((event.target as Element).closest('button, input, a, select, textarea, [role="slider"]')) return;
        lastSwipe.current = undefined;
        start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        const point = start.current;
        if (point?.id !== event.pointerId) return;
        const dx = event.clientX - point.x;
        const dy = event.clientY - point.y;
        if (Math.hypot(dx, dy) > 10) onMovement?.();
        if (dy > 12 && dy > Math.abs(dx) && !event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      },
      onPointerUp(event: PointerEvent<HTMLDivElement>) {
        const point = start.current;
        if (point?.id !== event.pointerId) return;
        start.current = null;
        if (!isSwipeToMini(event.clientX - point.x, event.clientY - point.y)) return;
        lastSwipe.current = performance.now();
        event.preventDefault();
        onMinimize?.();
      },
      onPointerCancel() { start.current = null; },
    },
  };
}
