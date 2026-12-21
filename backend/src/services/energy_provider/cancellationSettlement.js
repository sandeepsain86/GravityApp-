const PLATFORM_COMMISSION_BPS = 1000;
const workflowPolicy = require('../../config/energy_provider/workflowPolicy');

function toPaise(value, label = 'amount') {
  const text = typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : String(value == null ? '0' : value).trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new TypeError(`${label} must be a non-negative amount with at most two decimal places.`);
  const paise = (BigInt(match[1]) * 100n) + BigInt((match[2] || '').padEnd(2, '0') || '0');
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`${label} is too large.`);
  return Number(paise);
}

function roundRatio(amount, numerator, denominator) {
  const value = BigInt(amount) * BigInt(numerator);
  const divisor = BigInt(denominator);
  return Number((value + divisor / 2n) / divisor);
}

function parseAdditionalCharges(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      throw new TypeError('Approved additional charges are not valid JSON.');
    }
  }
  return [];
}

function percentToBasisPoints(value) {
  const percent = Number(value);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new TypeError('Work completion percentage must be between 0 and 100.');
  }
  return Math.round(percent * 100);
}

function calculateCancellationSettlement({
  initiation = 'customer',
  checkedIn = false,
  acceptedQuote = null,
  requestServiceCharge = 0,
  requestPrioritySurcharge = 0,
  travelExpense = 0,
  travelVerified = false,
  completionPercent = null,
  travelGstRateBps = workflowPolicy.cancellationTravelGstRateBps,
  defaultGstRateBps = workflowPolicy.cancellationServiceGstRateBps,
  diagnosisCompleted = false,
}) {
  const requestBase = toPaise(requestServiceCharge, 'request service charge')
    + toPaise(requestPrioritySurcharge, 'request priority surcharge');
  const travelPaise = travelVerified ? toPaise(travelExpense, 'travel expense') : 0;
  const hasAcceptedQuote = Boolean(acceptedQuote);
  const isProviderInitiated = initiation === 'provider';
  const completionBps = completionPercent == null
    ? null
    : percentToBasisPoints(completionPercent);

  if (hasAcceptedQuote && completionBps == null) {
    throw new TypeError('A completion percentage is required for an accepted estimate.');
  }
  if (hasAcceptedQuote && completionPercent != null && !isProviderInitiated
    && (completionPercent < 35 || completionPercent > 95)) {
    throw new TypeError('Customer cancellation completion must be between 35 and 95 percent.');
  }

  let workPaise = 0;
  let diagnosisPaise = 0;
  let additionalPaise = 0;
  let serviceGstRateBps = defaultGstRateBps;

  if (hasAcceptedQuote) {
    const serviceWorkBase = toPaise(acceptedQuote.service_charge || 0, 'accepted service charge')
      + toPaise(acceptedQuote.parts_total || 0, 'accepted parts total')
      + toPaise(acceptedQuote.priority_surcharge || 0, 'accepted priority surcharge');
    workPaise = roundRatio(serviceWorkBase, completionBps, 10000);
    serviceGstRateBps = Math.round(Number(acceptedQuote.gst_rate || 0) * 100);
    if (!Number.isSafeInteger(serviceGstRateBps) || serviceGstRateBps < 0 || serviceGstRateBps > 10000) {
      throw new TypeError('The accepted estimate has an invalid GST rate.');
    }
    if (diagnosisCompleted) {
      diagnosisPaise = toPaise(acceptedQuote.diagnosis_charge || 0, 'accepted diagnosis charge');
    }
    additionalPaise = parseAdditionalCharges(acceptedQuote.additional_charges)
      .reduce((sum, item) => {
        if (!item || typeof item !== 'object') throw new TypeError('An approved additional charge is invalid.');
        return sum + toPaise(item.amount || 0, 'approved additional charge');
      }, 0);
  } else if (isProviderInitiated) {
    workPaise = roundRatio(requestBase, completionBps == null ? 0 : completionBps, 10000);
  } else if (checkedIn) {
    workPaise = roundRatio(requestBase, 2000, 10000);
  }

  const serviceSubtotalPaise = workPaise + diagnosisPaise + additionalPaise;
  const travelGstPaise = roundRatio(travelPaise, travelGstRateBps, 10000);
  const serviceGstPaise = roundRatio(serviceSubtotalPaise, serviceGstRateBps, 10000);
  const totalPaise = serviceSubtotalPaise + travelPaise + serviceGstPaise + travelGstPaise;
  const serviceCommissionPaise = roundRatio(serviceSubtotalPaise, PLATFORM_COMMISSION_BPS, 10000);

  return {
    currency: 'INR',
    completionPercent: completionPercent == null ? null : Number(completionPercent),
    componentsPaise: {
      work: workPaise,
      diagnosis: diagnosisPaise,
      approvedAdditional: additionalPaise,
      travel: travelPaise,
      serviceGst: serviceGstPaise,
      travelGst: travelGstPaise,
      subtotal: serviceSubtotalPaise + travelPaise,
      total: totalPaise,
      providerGross: serviceSubtotalPaise + travelPaise,
      platformCommission: serviceCommissionPaise,
      providerNet: serviceSubtotalPaise - serviceCommissionPaise + travelPaise,
    },
    gstRateBps: {
      service: serviceGstRateBps,
      travel: travelGstRateBps,
    },
    travelVerified: Boolean(travelVerified),
    demoOnly: true,
  };
}

function rupeesFromPaise(paise) {
  return Number((Number(paise) / 100).toFixed(2));
}

function presentSettlement(settlement) {
  return {
    ...settlement,
    components: Object.fromEntries(
      Object.entries(settlement.componentsPaise).map(([key, value]) => [key, rupeesFromPaise(value)]),
    ),
    gstRatePercent: {
      service: settlement.gstRateBps.service / 100,
      travel: settlement.gstRateBps.travel / 100,
    },
  };
}

module.exports = {
  calculateCancellationSettlement,
  percentToBasisPoints,
  presentSettlement,
  roundRatio,
  rupeesFromPaise,
  toPaise,
};
