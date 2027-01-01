const active = new Map();

function begin(key) {
  if (active.has(key)) {
    const error = new Error('An OTP request is already in progress. Try again shortly.');
    error.status = 429;
    error.code = 'OTP_IN_PROGRESS';
    throw error;
  }
  active.set(key, true);
  return () => active.delete(key);
}

module.exports = { begin };
