// Standard (base) service charges for the selected category and work type.
// Later trail choices (make, fault tags, follow-up) must not change this price.
// Priority extra charges are added separately by the booking total.

const CATEGORY_NAMES = /^(electrician|plc|vfd(?:\s*\/\s*servo)?|panel(?:\s*\/\s*mcc)?|cabling|cable)$/i;

const CATEGORY_WORK_CHARGES = {
  electrician: [
    { match: /motor/i, charge: 899, label: 'Electrician · Motor / machine wiring' },
    { match: /distribution|db panel|\bmcb\b/i, charge: 599, label: 'Electrician · Power distribution' },
    { match: /wiring|cabling/i, charge: 499, label: 'Electrician · Industrial wiring' },
    { match: /light/i, charge: 349, label: 'Electrician · Industrial lighting' },
    { match: /earth/i, charge: 699, label: 'Electrician · Earthing' },
    { match: /generator|\bdg\b/i, charge: 549, label: 'Electrician · Generator / DG set' },
    { match: /breakdown|emergency/i, charge: 899, label: 'Electrician · Breakdown / emergency' },
  ],
  vfd_servo: [
    { match: /servo/i, charge: 1299, label: 'Servo drive service' },
    { match: /./, charge: 1199, label: 'VFD / drive service' },
  ],
  plc: [
    { match: /hmi/i, charge: 1099, label: 'HMI service' },
    { match: /scada/i, charge: 1899, label: 'SCADA service' },
    { match: /./, charge: 1399, label: 'PLC service' },
  ],
  panel_mcc: [
    { match: /new|build|fabricat|control panel wiring/i, charge: 2499, label: 'Panel · New panel work' },
    { match: /./, charge: 1499, label: 'Panel · Service / troubleshooting' },
  ],
  cabling: [
    { match: /./, charge: 499, label: 'Cable repair' },
  ],
};

const CATEGORY_DEFAULTS = {
  electrician: { charge: 499, label: 'Electrician service' },
  vfd_servo: { charge: 1199, label: 'VFD / drive service' },
  plc: { charge: 1399, label: 'PLC service' },
  panel_mcc: { charge: 1499, label: 'Panel · Service / troubleshooting' },
  cabling: { charge: 499, label: 'Cable repair' },
};

// Used when the category is unknown. More specific names come first so
// "Motor / Machine Wiring" is not priced as a generic wire fix.
export const STANDARD_TASK_CHARGES = [
  { match: /panel build|fabricat|new panel/i, charge: 2499, label: 'Panel · New panel work' },
  { match: /servo/i, charge: 1299, label: 'Servo service' },
  { match: /hmi/i, charge: 1099, label: 'HMI service' },
  { match: /scada/i, charge: 1899, label: 'SCADA service' },
  { match: /plc/i, charge: 1399, label: 'PLC service' },
  { match: /vfd|drive|inverter/i, charge: 1199, label: 'VFD / drive service' },
  { match: /motor/i, charge: 899, label: 'Motor service' },
  { match: /mcb|distribution|rccb|breaker/i, charge: 599, label: 'Electrician · MCB / DB work' },
  { match: /earthing|grounding/i, charge: 699, label: 'Electrician · Earthing' },
  { match: /light|fan|chandelier|tube/i, charge: 349, label: 'Electrician · Light / fan' },
  { match: /socket|switch|board|plug point/i, charge: 399, label: 'Electrician · Socket / switch' },
  { match: /wire|wiring|short.?circuit|rewiring/i, charge: 499, label: 'Electrician · Wire fix' },
  { match: /meter|connection|generator|\bdg\b/i, charge: 549, label: 'Electrician · Meter / connection' },
  { match: /panel|mcc|pcc|distribution board build/i, charge: 1499, label: 'Panel · Service / troubleshooting' },
  { match: /safety audit|audit|inspection/i, charge: 1999, label: 'Electrical safety audit' },
  { match: /install/i, charge: 999, label: 'Equipment installation' },
  { match: /amc|maintenance visit/i, charge: 799, label: 'Maintenance visit' },
  { match: /emergency|machine down|breakdown/i, charge: 899, label: 'Emergency visit' },
  { match: /power|trip|no.?supply/i, charge: 749, label: 'Power / tripping fault' },
  { match: /other|general|general visit|diagnos/i, charge: 499, label: 'General service visit' },
];

const FALLBACK_CHARGE = { charge: 499, label: 'General service visit' };
const ROOT_STEP_CODES = new Set(['work_type', 'panel_type', 'cable_type']);

function choiceText(item) {
  if (!item) return '';
  return `${item.optionName || item.name || ''} ${item.optionSummary || item.summary || ''}`.trim();
}

function selectedWorkType(draft) {
  const trail = (draft && draft.trail) || [];
  const choices = trail.filter((item) => item.type === 'choice' && choiceText(item));
  const steps = (draft && draft.steps) || [];
  const root = steps.find((step) => ROOT_STEP_CODES.has(step.code));
  if (root) {
    const picked = choices.find((item) => item.stepId === root.id);
    if (picked) return choiceText(picked);
  }
  const workLike = choices.find((item) => !CATEGORY_NAMES.test(String(item.optionName || '').trim()));
  return choiceText(workLike || choices[0]);
}

function matchTable(table, text) {
  if (!text) return null;
  return table.find((entry) => entry.match.test(text)) || null;
}

function chargeFromText(categoryCode, text) {
  const category = String(categoryCode || '').trim();
  if (category && CATEGORY_WORK_CHARGES[category]) {
    const found = matchTable(CATEGORY_WORK_CHARGES[category], text);
    if (found) return { charge: found.charge, label: found.label };
    const general = matchTable(STANDARD_TASK_CHARGES, text);
    if (general) return { charge: general.charge, label: general.label };
    return CATEGORY_DEFAULTS[category] || FALLBACK_CHARGE;
  }
  const found = matchTable(STANDARD_TASK_CHARGES, text);
  return found ? { charge: found.charge, label: found.label } : FALLBACK_CHARGE;
}

/** Find the standard charge for the selected category and work type. */
export function standardTaskCharge(draft) {
  const text = selectedWorkType(draft);
  if (!text) return null;
  return chargeFromText(draft && draft.categoryCode, text);
}

export function formatCharge(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}
