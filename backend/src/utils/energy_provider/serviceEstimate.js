const workflowPolicy = require('../../config/energy_provider/workflowPolicy');
const { roundRatio, toPaise, rupeesFromPaise } = require('../../services/energy_provider/cancellationSettlement');

const GST_RATE = workflowPolicy.cancellationServiceGstRateBps / 100;

function calculateServiceEstimate(
  serviceCharge,
  partsTotal,
  prioritySurcharge = 0,
  diagnosisCharge = 0,
  additionalCharges = [],
) {
  const additionalPaise = additionalCharges.reduce(
    (sum, item) => sum + toPaise(item.amount || 0, 'additional charge'),
    0,
  );
  const subtotalPaise = toPaise(serviceCharge || 0, 'service charge')
    + toPaise(partsTotal || 0, 'parts total')
    + toPaise(prioritySurcharge || 0, 'priority surcharge')
    + toPaise(diagnosisCharge || 0, 'diagnosis charge')
    + additionalPaise;
  const gstAmountPaise = roundRatio(subtotalPaise, workflowPolicy.cancellationServiceGstRateBps, 10000);
  const totalPaise = subtotalPaise + gstAmountPaise;
  return {
    subtotal: rupeesFromPaise(subtotalPaise),
    gstRate: GST_RATE,
    gstAmount: rupeesFromPaise(gstAmountPaise),
    totalAmount: rupeesFromPaise(totalPaise),
  };
}

module.exports = { GST_RATE, calculateServiceEstimate };
