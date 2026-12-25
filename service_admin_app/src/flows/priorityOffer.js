export const PRIORITY_OFFERS = {
  critical: { minimum: 200, maximum: 200, step: 0 },
  urgent: { minimum: 150, maximum: 150, step: 0 },
  standard: { minimum: 0, maximum: 0, step: 0 },
};

export function priorityOfferAmounts(priority) {
  const config = PRIORITY_OFFERS[priority];
  if (!config) return [];
  return [config.minimum];
}

export function minimumPriorityOffer(priority) {
  return PRIORITY_OFFERS[priority] ? PRIORITY_OFFERS[priority].minimum : 0;
}

export function isValidPriorityOffer(priority, amount) {
  const config = PRIORITY_OFFERS[priority];
  return Boolean(config) && Number.isInteger(amount) && amount === config.minimum;
}

export function normalizeRepairUrgency(value) {
  if (value === 'emergency') return 'critical';
  return ['critical', 'urgent', 'standard'].includes(value) ? value : 'standard';
}
