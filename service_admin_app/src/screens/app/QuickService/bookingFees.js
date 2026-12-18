// Booking fee values mirror the server (backend/src/services/energy_provider/tripFees.js).
// Keep these in sync with VISIT_MINIMUM_INR and TRAVEL_RATE_INR_PER_KM there.
export const SERVICE_VISIT_FEE_INR = 200;
export const SERVICE_TRAVEL_RATE_INR_PER_KM = 12;

export function formatRupees(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

export function estimateVisitTotal(distanceKm) {
  const km = Number.isFinite(Number(distanceKm)) && Number(distanceKm) > 0 ? Number(distanceKm) : 0;
  return Math.round(km * SERVICE_TRAVEL_RATE_INR_PER_KM) + SERVICE_VISIT_FEE_INR;
}
