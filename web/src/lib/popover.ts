export type PopoverInput = {
  triggerRect: { top: number; bottom: number; left: number; width: number };
  viewportWidth: number;
  viewportHeight: number;
  panelWidth: number;
  panelHeight: number;
  gap?: number;
  margin?: number;
};

export type PopoverPosition = {
  placement: 'bottom' | 'top';
  left: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
};

/** Computes fixed viewport coordinates and maxHeight so popovers never clip inside cards or off-screen. */
export function computePopoverPosition({
  triggerRect,
  viewportWidth,
  viewportHeight,
  panelWidth,
  panelHeight,
  gap = 6,
  margin = 12,
}: PopoverInput): PopoverPosition {
  const spaceBelow = Math.max(0, viewportHeight - triggerRect.bottom - margin);
  const spaceAbove = Math.max(0, triggerRect.top - margin);
  const useBottom = spaceBelow >= panelHeight || spaceBelow >= spaceAbove;
  const available = useBottom ? spaceBelow : spaceAbove;
  const maxLeft = Math.max(margin, viewportWidth - panelWidth - margin);
  const left = Math.min(Math.max(margin, triggerRect.left), maxLeft);

  if (useBottom) {
    return {
      placement: 'bottom',
      left,
      top: triggerRect.bottom + gap,
      maxHeight: Math.max(180, available - gap),
    };
  }

  return {
    placement: 'top',
    left,
    bottom: viewportHeight - triggerRect.top + gap,
    maxHeight: Math.max(180, available - gap),
  };
}
