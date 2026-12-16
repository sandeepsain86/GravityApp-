import {
  isValidPriorityOffer,
  minimumPriorityOffer,
  normalizeRepairUrgency,
  priorityOfferAmounts,
} from './priorityOffer';

describe('priority offer amounts', () => {
  test('starts Critical and Urgent at their minimums and includes the ₹700 cap', () => {
    const critical = priorityOfferAmounts('critical');
    const urgent = priorityOfferAmounts('urgent');

    expect(critical[0]).toBe(200);
    expect(critical[critical.length - 1]).toBe(700);
    expect(urgent[0]).toBe(120);
    expect(urgent[urgent.length - 1]).toBe(700);
  });

  test('allows only configured ₹30 steps (plus the final cap) and keeps Standard free', () => {
    expect(isValidPriorityOffer('critical', 230)).toBe(true);
    expect(isValidPriorityOffer('critical', 700)).toBe(true);
    expect(isValidPriorityOffer('critical', 250)).toBe(false);
    expect(isValidPriorityOffer('urgent', 120)).toBe(true);
    expect(isValidPriorityOffer('urgent', 700)).toBe(true);
    expect(isValidPriorityOffer('standard', 0)).toBe(true);
    expect(isValidPriorityOffer('standard', 30)).toBe(false);
    expect(minimumPriorityOffer('critical')).toBe(200);
    expect(minimumPriorityOffer('urgent')).toBe(120);
  });

  test('maps the former Emergency repair choice to Critical', () => {
    expect(normalizeRepairUrgency('emergency')).toBe('critical');
    expect(normalizeRepairUrgency('urgent')).toBe('urgent');
    expect(normalizeRepairUrgency('unknown')).toBe('standard');
  });
});
