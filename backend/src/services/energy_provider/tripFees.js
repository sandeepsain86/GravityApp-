const workflowPolicy = require('../../config/energy_provider/workflowPolicy');

const VISIT_MINIMUM_INR = workflowPolicy.visitMinimumInr;
const TRAVEL_RATE_INR_PER_KM = workflowPolicy.travelRateInrPerKm;

function roundedKm(value) {
  const distance = Number(value);
  if (!Number.isFinite(distance) || distance < 0) return 0;
  return Math.round(distance * 100) / 100;
}

function travelAmount(distanceKm, multiplier = 1) {
  return Math.round(roundedKm(distanceKm) * TRAVEL_RATE_INR_PER_KM * multiplier);
}

function visitAmount(distanceKm) {
  return VISIT_MINIMUM_INR + travelAmount(distanceKm);
}

// Cancellation percentages apply to the server-held service base, not GPS
// travel estimates. Assigned/scheduled use the base service charge plus
// priority surcharge; in-progress uses the approved quote total when present.
const CANCELLATION_FEE_BPS = {
  assigned: 2000,   // 20% while assigned / scheduled
  scheduled: 2000,  // 20%
  in_progress: 3000, // 30% once work has started
};

/** Percentage-based cancellation fee for an active (assigned) job. */
function cancellationFeePercent(requestStatus) {
  return (CANCELLATION_FEE_BPS[requestStatus] || 0) / 100;
}

function cancellationFeeAmount(baseAmount, requestStatus) {
  const base = Number(baseAmount);
  if (!Number.isFinite(base) || base < 0) return 0;
  return Math.round(base * cancellationFeePercent(requestStatus) / 100);
}

function cancellationAmount(distanceKm, trackingStatus) {
  if (trackingStatus === 'arrived') return visitAmount(distanceKm);
  return travelAmount(distanceKm, 2);
}

function presentTripEstimate(job) {
  if (!job) return null;
  const travelledKm = roundedKm(job.trip_distance_km);
  const trackingStatus = job.trip_tracking_status || 'not_started';
  const savedCancellationAmount = trackingStatus === 'cancelled'
    && job.trip_fee_status === 'cancellation_estimate'
    ? Number(job.trip_fee_amount || 0)
    : null;
  return {
    trackingStatus,
    trackingQuality: job.trip_tracking_quality || 'unverified',
    trackingAccuracyM: job.trip_tracking_accuracy_m == null
      ? null
      : Number(job.trip_tracking_accuracy_m),
    trackingUpdatedAt: job.trip_tracking_updated_at || null,
    travelledKm,
    visitEstimateAmount: trackingStatus === 'arrived' ? visitAmount(travelledKm) : null,
    cancellationEstimateAmount: Number.isFinite(savedCancellationAmount)
      ? savedCancellationAmount
      : cancellationAmount(travelledKm, trackingStatus),
    minimumVisitFee: VISIT_MINIMUM_INR,
    perKmRate: TRAVEL_RATE_INR_PER_KM,
    currency: 'INR',
    isEstimate: true,
  };
}

module.exports = {
  VISIT_MINIMUM_INR,
  TRAVEL_RATE_INR_PER_KM,
  cancellationAmount,
  cancellationFeeAmount,
  cancellationFeePercent,
  presentTripEstimate,
  roundedKm,
  travelAmount,
  visitAmount,
};
