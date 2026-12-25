// Both apps and the admin console read the same submitted reviews, not cached profile defaults.
const ratingRowsSql = `
  SELECT partner_id, rating FROM energy_provider.job_ratings WHERE rating BETWEEN 1 AND 5
  UNION ALL
  SELECT partner_id, rating FROM public.repair_ratings WHERE rating BETWEEN 1 AND 5
`;

const ratingSummarySql = (where = '') => `
  SELECT partner_id, AVG(rating)::numeric AS average_rating, COUNT(*)::int AS rating_count
    FROM (${ratingRowsSql}) AS reviews
    ${where}
   GROUP BY partner_id`;

async function readPartnerSummary(partnerId, client) {
  if (
    !client
    || typeof client.query !== 'function'
    || client.ready === false
    || (!client.pool && !client.sqlite)
  ) {
    return { rating: 0, rating_count: 0 };
  }
  const result = await client.query(ratingSummarySql('WHERE partner_id = $1'), [partnerId]);
  const rows = Array.isArray(result) ? result : (result?.rows || []);
  const result = await client.query(ratingSummarySql('WHERE partner_id = $1'), [partnerId]);
  const rows = Array.isArray(result) ? result : result.rows;
  return { rating: Number(rows[0]?.average_rating ?? 0), rating_count: rows[0]?.rating_count ?? 0 };
}

async function refreshPartnerSummary(partnerId, client) {
  // Serialize cache refreshes across different jobs for this partner. The following
  // SELECT gets a fresh READ COMMITTED snapshot after any preceding writer commits.
  await client.query('SELECT id FROM energy_provider.users WHERE id = $1 FOR NO KEY UPDATE', [partnerId]);
  const summary = await readPartnerSummary(partnerId, client);
  await client.query(
    'UPDATE energy_provider.users SET rating = $2, rating_count = $3, updated_at = NOW() WHERE id = $1',
    [partnerId, summary.rating, summary.rating_count],
  );
  return summary;
}

module.exports = { ratingSummarySql, readPartnerSummary, refreshPartnerSummary };
