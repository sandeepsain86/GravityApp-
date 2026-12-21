function integerSetting(name, fallback, minimum, maximum) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

function moneySetting(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) {
    throw new Error(`${name} must be a non-negative amount with at most two decimal places.`);
  }
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount > 1000000) {
    throw new Error(`${name} must not exceed INR 1,000,000.`);
  }
  return amount;
}

module.exports = Object.freeze({
  arrivalRadiusMeters: integerSetting('SERVICE_ARRIVAL_RADIUS_METERS', 100, 25, 1000),
  arrivalMaxAccuracyMeters: integerSetting('SERVICE_ARRIVAL_MAX_ACCURACY_METERS', 50, 5, 200),
  arrivalLocationMaxAgeMs: integerSetting('SERVICE_ARRIVAL_LOCATION_MAX_AGE_MS', 30000, 5000, 120000),
  cancellationResponseTimeoutHours: integerSetting('SERVICE_CANCELLATION_RESPONSE_TIMEOUT_HOURS', 48, 1, 720),
  cancellationTravelGstRateBps: integerSetting('SERVICE_CANCELLATION_TRAVEL_GST_RATE_BPS', 1800, 0, 10000),
  cancellationServiceGstRateBps: integerSetting('SERVICE_CANCELLATION_SERVICE_GST_RATE_BPS', 1800, 0, 10000),
  cancellationMonthlyFreeProviderLimit: integerSetting('PROVIDER_CANCELLATION_FREE_LIMIT_MONTHLY', 2, 0, 100),
  cancellationPerformancePenaltyPoints: integerSetting('PROVIDER_CANCELLATION_PENALTY_POINTS', 5, 0, 1000),
  expertAssistanceFeePaise: Math.round(moneySetting('EXPERT_ASSISTANCE_FEE_INR', 200) * 100),
  visitMinimumInr: moneySetting('SERVICE_VISIT_MINIMUM_INR', 200),
  travelRateInrPerKm: moneySetting('SERVICE_TRAVEL_RATE_INR_PER_KM', 12),
});
