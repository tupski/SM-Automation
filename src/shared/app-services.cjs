const { APP_INFO, normalizeResult, normalizeFailure } = require('./app-contract.cjs');

function createAppServices(runtime = {}) {
  const { name = APP_INFO.name, version = APP_INFO.version, health = 'healthy' } = runtime;
  return Object.freeze({
    getInfo: async () => normalizeResult({ name, version }),
    getVersion: async () => normalizeResult({ version }),
    getHealth: async () => normalizeResult({ status: health })
  });
}

function normalizeServiceFailure(error) {
  return normalizeFailure(error);
}

module.exports = Object.freeze({ createAppServices, normalizeServiceFailure });
