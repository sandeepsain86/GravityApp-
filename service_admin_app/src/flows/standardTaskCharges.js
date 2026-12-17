// Standard (base) service charges per task option.
// These are the fixed visit/service charges shown to the customer while they
// fill the request form. Priority extra charges (critical / urgent) are
// separate and are added on top of these by the existing priority flow.

export const STANDARD_TASK_CHARGES = [
  // Electrician
  { match: /wire|wiring|short.?circuit|rewiring/i, charge: 499, label: 'Electrician · Wire fix' },
  { match: /socket|switch|board|plug point/i, charge: 399, label: 'Electrician · Socket / switch' },
  { match: /light|fan|chandelier|tube/i, charge: 349, label: 'Electrician · Light / fan' },
  { match: /mcb|distribution|rccb|breaker/i, charge: 599, label: 'Electrician · MCB / DB work' },
  { match: /earthing|grounding/i, charge: 699, label: 'Electrician · Earthing' },
  { match: /meter|connection/i, charge: 549, label: 'Electrician · Meter / connection' },
  // Panel / MCC work
  // Specific new-panel terms must come before the generic panel matcher.
  { match: /panel build|fabricat|new panel/i, charge: 2499, label: 'Panel · New panel work' },
  { match: /panel|mcc|pcc|distribution board build/i, charge: 1499, label: 'Panel · Service / troubleshooting' },
  // Automation / drives
  { match: /vfd|drive|inverter/i, charge: 1199, label: 'VFD / drive service' },
  { match: /servo/i, charge: 1299, label: 'Servo service' },
  { match: /plc/i, charge: 1399, label: 'PLC service' },
  { match: /hmi/i, charge: 1099, label: 'HMI service' },
  { match: /scada/i, charge: 1899, label: 'SCADA service' },
  { match: /motor/i, charge: 899, label: 'Motor service' },
  // Safety / audit / install
  { match: /safety audit|audit|inspection/i, charge: 1999, label: 'Electrical safety audit' },
  { match: /install/i, charge: 999, label: 'Equipment installation' },
  { match: /amc|maintenance visit/i, charge: 799, label: 'Maintenance visit' },
  // Emergency marketplace fallback
  { match: /emergency|machine down|breakdown/i, charge: 899, label: 'Emergency visit' },
  { match: /power|trip|no.?supply/i, charge: 749, label: 'Power / tripping fault' },
  { match: /other|general|general visit|diagnos/i, charge: 499, label: 'General service visit' },
];

const FALLBACK_CHARGE = 499;

/** Find the standard charge for the option the customer picked in the flow. */
export function standardTaskCharge(draft) {
  const trail = (draft && draft.trail) || [];
  const chosen = trail
    .filter((item) => item.type === 'choice' && (item.optionName || item.optionSummary))
    .map((item) => `${item.optionName || ''} ${item.optionSummary || ''}`)
    .join(' · ');
  if (!chosen) return null;
  const found = STANDARD_TASK_CHARGES.find((entry) => entry.match.test(chosen));
  if (found) return { charge: found.charge, label: found.label };
  return { charge: FALLBACK_CHARGE, label: 'General service visit' };
}

export function formatCharge(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}
