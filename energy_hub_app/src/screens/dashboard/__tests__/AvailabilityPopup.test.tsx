import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AvailabilityPopup, shouldDismissSwipe } from '../AvailabilityPopup';

describe('AvailabilityPopup', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the matched job count and opens the jobs screen', () => {
    const onViewJobs = jest.fn();
    const onDismiss = jest.fn();
    const screen = render(
      <AvailabilityPopup count={3} onViewJobs={onViewJobs} onDismiss={onDismiss} />,
    );

    expect(screen.getByText('3 jobs available for you')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('View available jobs'));
    expect(onViewJobs).toHaveBeenCalledTimes(1);
  });

  it('auto-dismisses after six seconds', () => {
    const onDismiss = jest.fn();
    render(<AvailabilityPopup count={1} onViewJobs={jest.fn()} onDismiss={onDismiss} />);

    jest.advanceTimersByTime(6000);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses when the popup is swiped up', () => {
    expect(shouldDismissSwipe(-50)).toBe(true);
    expect(shouldDismissSwipe(-20)).toBe(false);
  });
});
