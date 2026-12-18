const AppError = require('../../../utils/energy_service/AppError');

// Keep the customer-facing task prices aligned with service_admin_app.
const STANDARD_TASK_CHARGES = [
  { match: /wire|wiring|short.?circuit|rewiring/i, charge: 499 },
  { match: /socket|switch|board|plug point/i, charge: 399 },
  { match: /light|fan|chandelier|tube/i, charge: 349 },
  { match: /mcb|distribution|rccb|breaker/i, charge: 599 },
  { match: /earthing|grounding/i, charge: 699 },
  { match: /meter|connection/i, charge: 549 },
  { match: /panel build|fabricat|new panel/i, charge: 2499 },
  { match: /panel|mcc|pcc|distribution board build/i, charge: 1499 },
  { match: /vfd|drive|inverter/i, charge: 1199 },
  { match: /servo/i, charge: 1299 },
  { match: /plc/i, charge: 1399 },
  { match: /hmi/i, charge: 1099 },
  { match: /scada/i, charge: 1899 },
  { match: /motor/i, charge: 899 },
  { match: /safety audit|audit|inspection/i, charge: 1999 },
  { match: /install/i, charge: 999 },
  { match: /amc|maintenance visit/i, charge: 799 },
  { match: /emergency|machine down|breakdown/i, charge: 899 },
  { match: /power|trip|no.?supply/i, charge: 749 },
  { match: /other|general|general visit|diagnos/i, charge: 499 },
];

const PRIORITY_OFFERS = {
  critical: { minimum: 200, maximum: 700, step: 30 },
  urgent: { minimum: 120, maximum: 700, step: 30 },
  standard: { minimum: 0, maximum: 0, step: 0 },
};

function standardTaskCharge(choices) {
  const selected = (choices || [])
    .map((choice) => `${choice.option && choice.option.name || ''} ${choice.option && choice.option.summary || ''}`)
    .join(' · ');
  if (!selected.trim()) return null;
  const match = STANDARD_TASK_CHARGES.find((entry) => entry.match.test(selected));
  return match ? match.charge : 499;
}

function priorityOfferAmount(priorityLevel, requestedAmount) {
  const policy = PRIORITY_OFFERS[priorityLevel];
  if (!policy) {
    throw new AppError('Choose a valid service priority.', 422, 'VALIDATION_ERROR');
  }
  const amount = requestedAmount == null ? policy.minimum : Number(requestedAmount);
  const valid = Number.isInteger(amount)
    && amount >= policy.minimum
    && amount <= policy.maximum
    && (priorityLevel === 'standard'
      || amount === policy.maximum
      || (amount - policy.minimum) % policy.step === 0);
  if (!valid) {
    throw new AppError('Choose a valid priority extra charge.', 422, 'VALIDATION_ERROR');
  }
  return amount;
}

function assertClientServiceCharge(requestedCharge, calculatedCharge) {
  if (requestedCharge != null && Number(requestedCharge) !== Number(calculatedCharge || 0)) {
    throw new AppError(
      'The fixed service charge changed. Review the current charge before submitting.',
      409,
      'SERVICE_CHARGE_CHANGED',
    );
  }
}

module.exports = {
  assertClientServiceCharge,
  priorityOfferAmount,
  standardTaskCharge,
};

