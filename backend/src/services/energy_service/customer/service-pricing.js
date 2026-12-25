const AppError = require('../../../utils/energy_service/AppError');

// Keep the customer-facing task prices aligned with service_admin_app.
const CATEGORY_NAMES = /^(electrician|plc|vfd(?:\s*\/\s*servo)?|panel(?:\s*\/\s*mcc)?|cabling|cable)$/i;

const CATEGORY_WORK_CHARGES = {
  electrician: [
    { match: /motor/i, charge: 899 },
    { match: /distribution|db panel|\bmcb\b/i, charge: 599 },
    { match: /wiring|cabling/i, charge: 499 },
    { match: /light/i, charge: 349 },
    { match: /earth/i, charge: 699 },
    { match: /generator|\bdg\b/i, charge: 549 },
    { match: /breakdown|emergency/i, charge: 899 },
  ],
  vfd_servo: [
    { match: /servo/i, charge: 1299 },
    { match: /./, charge: 1199 },
  ],
  plc: [
    { match: /hmi/i, charge: 1099 },
    { match: /scada/i, charge: 1899 },
    { match: /./, charge: 1399 },
  ],
  panel_mcc: [
    { match: /new|build|fabricat|control panel wiring/i, charge: 2499 },
    { match: /./, charge: 1499 },
  ],
  cabling: [
    { match: /./, charge: 499 },
  ],
};

const CATEGORY_DEFAULTS = {
  electrician: 499,
  vfd_servo: 1199,
  plc: 1399,
  panel_mcc: 1499,
  cabling: 499,
};

const STANDARD_TASK_CHARGES = [
  { match: /panel build|fabricat|new panel/i, charge: 2499 },
  { match: /servo/i, charge: 1299 },
  { match: /hmi/i, charge: 1099 },
  { match: /scada/i, charge: 1899 },
  { match: /plc/i, charge: 1399 },
  { match: /vfd|drive|inverter/i, charge: 1199 },
  { match: /motor/i, charge: 899 },
  { match: /mcb|distribution|rccb|breaker/i, charge: 599 },
  { match: /earthing|grounding/i, charge: 699 },
  { match: /light|fan|chandelier|tube/i, charge: 349 },
  { match: /socket|switch|board|plug point/i, charge: 399 },
  { match: /wire|wiring|short.?circuit|rewiring/i, charge: 499 },
  { match: /meter|connection|generator|\bdg\b/i, charge: 549 },
  { match: /panel|mcc|pcc|distribution board build/i, charge: 1499 },
  { match: /safety audit|audit|inspection/i, charge: 1999 },
  { match: /install/i, charge: 999 },
  { match: /amc|maintenance visit/i, charge: 799 },
  { match: /emergency|machine down|breakdown/i, charge: 899 },
  { match: /power|trip|no.?supply/i, charge: 749 },
  { match: /other|general|general visit|diagnos/i, charge: 499 },
];

const PRIORITY_OFFERS = {
  critical: { amount: 200 },
  urgent: { amount: 150 },
  standard: { amount: 0 },
};

function choiceText(choice) {
  const option = choice && choice.option ? choice.option : choice;
  return `${(option && option.name) || ''} ${(option && option.summary) || ''}`.trim();
}

function selectedWorkType(choices) {
  const list = (choices || []).filter((choice) => choiceText(choice));
  const workLike = list.find((choice) => {
    const name = String((choice.option && choice.option.name) || choice.name || '').trim();
    return name && !CATEGORY_NAMES.test(name);
  });
  return choiceText(workLike || list[0]);
}

function matchTable(table, text) {
  if (!text) return null;
  return table.find((entry) => entry.match.test(text)) || null;
}

function standardTaskCharge(choices, categoryCode) {
  const text = selectedWorkType(choices);
  if (!text) return null;
  const category = String(categoryCode || '').trim();
  if (category && CATEGORY_WORK_CHARGES[category]) {
    const found = matchTable(CATEGORY_WORK_CHARGES[category], text);
    if (found) return found.charge;
    const general = matchTable(STANDARD_TASK_CHARGES, text);
    if (general) return general.charge;
    return CATEGORY_DEFAULTS[category] || 499;
  }
  const match = matchTable(STANDARD_TASK_CHARGES, text);
  return match ? match.charge : 499;
}

function priorityOfferAmount(priorityLevel, requestedAmount) {
  const policy = PRIORITY_OFFERS[priorityLevel];
  if (!policy) {
    throw new AppError('Choose a valid service priority.', 422, 'VALIDATION_ERROR');
  }
  const amount = requestedAmount == null ? policy.amount : Number(requestedAmount);
  if (!Number.isInteger(amount) || amount !== policy.amount) {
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
