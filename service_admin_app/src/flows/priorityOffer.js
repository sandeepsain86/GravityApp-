export const PRIORITY_OFFERS = {
  critical: { minimum: 200, maximum: 700, step: 30 },
  urgent: { minimum: 120, maximum: 700, step: 30 },
  standard: { minimum: 0, maximum: 0, step: 0 },
};

export function priorityOfferAmounts(priority) {
  const config = PRIORITY_OFFERS[priority];
  if (!config || config.minimum === config.maximum) return [];

  const amounts = [];
  for (let amount = config.minimum; amount <= config.maximum; amount += config.step) {
    amounts.push(amount);
  }
  if (amounts[amounts.length - 1] !== config.maximum) amounts.push(config.maximum);
  return amounts;
}

export function minimumPriorityOffer(priority) {
  return PRIORITY_OFFERS[priority] ? PRIORITY_OFFERS[priority].minimum : 0;
}

export function isValidPriorityOffer(priority, amount) {
  const config = PRIORITY_OFFERS[priority];
  if (!config || !Number.isInteger(amount) || amount < config.minimum || amount > config.maximum) {
    return false;
  }
  if (priority === 'standard') return amount === 0;
  return amount === config.maximum || (amount - config.minimum) % config.step === 0;
}

export function normalizeRepairUrgency(value) {
  if (value === 'emergency') return 'critical';
  return ['critical', 'urgent', 'standard'].includes(value) ? value : 'standard';
}
