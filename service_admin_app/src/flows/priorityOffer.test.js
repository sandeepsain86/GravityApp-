import {
  isValidPriorityOffer,
  minimumPriorityOffer,
  normalizeRepairUrgency,
  priorityOfferAmounts,
} from './priorityOffer';

describe('priority offer amounts', () => {
  test('uses the fixed Critical and Urgent extra charges', () => {
    expect(priorityOfferAmounts('critical')).toEqual([200]);
    expect(priorityOfferAmounts('urgent')).toEqual([150]);
    expect(priorityOfferAmounts('standard')).toEqual([0]);
  });

  test('allows only the fixed extra charge for each priority', () => {
    expect(isValidPriorityOffer('critical', 200)).toBe(true);
    expect(isValidPriorityOffer('critical', 230)).toBe(false);
    expect(isValidPriorityOffer('urgent', 150)).toBe(true);
    expect(isValidPriorityOffer('urgent', 120)).toBe(false);
    expect(isValidPriorityOffer('standard', 0)).toBe(true);
    expect(isValidPriorityOffer('standard', 30)).toBe(false);
    expect(minimumPriorityOffer('critical')).toBe(200);
    expect(minimumPriorityOffer('urgent')).toBe(150);
  });

  test('maps the former Emergency repair choice to Critical', () => {
    expect(normalizeRepairUrgency('emergency')).toBe('critical');
    expect(normalizeRepairUrgency('urgent')).toBe('urgent');
    expect(normalizeRepairUrgency('unknown')).toBe('standard');
  });
});
