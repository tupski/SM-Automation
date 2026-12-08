const APP_INFO = Object.freeze({ name: 'SM Automation', version: '1.0.0' });

function normalizeError(error) {
  const detail = error instanceof Error ? error.message : 'Service unavailable';
  return Object.freeze({ code: 'SERVICE_UNAVAILABLE', message: detail });
}

function normalizeResult(data) {
  return Object.freeze({ ok: true, data });
}

function normalizeFailure(error) {
  return Object.freeze({ ok: false, error: normalizeError(error) });
}

module.exports = Object.freeze({ APP_INFO, normalizeResult, normalizeFailure });
