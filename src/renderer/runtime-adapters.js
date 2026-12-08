function normalizeFailure(error) {
  const detail = error instanceof Error ? error.message : 'Service unavailable';
  return Object.freeze({ ok: false, error: Object.freeze({ code: 'SERVICE_UNAVAILABLE', message: detail }) });
}

function createDesktopAdapter(api) {
  if (!api || ['getInfo', 'getVersion', 'getHealth'].some((name) => typeof api[name] !== 'function')) {
    throw new Error('Electron preload app API unavailable');
  }
  return Object.freeze({
    runtime: 'desktop',
    app: Object.freeze({
      getInfo: () => api.getInfo(),
      getVersion: () => api.getVersion(),
      getHealth: () => api.getHealth()
    })
  });
}

function createWebAdapter(baseUrl) {
  async function read(endpoint) {
    const response = await fetch(new URL(endpoint, baseUrl), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'same-origin'
    });
    const body = await response.json();
    if (!response.ok || body.ok !== true) {
      throw new Error(body.error?.message || `Local service request failed (${response.status})`);
    }
    return body;
  }
  return Object.freeze({
    runtime: 'web',
    app: Object.freeze({
      getInfo: () => read('/api/app-info'),
      getVersion: () => read('/api/version'),
      getHealth: () => read('/api/health')
    })
  });
}

export function createRuntimeAdapter(scope = window) {
  const electronSignal = typeof scope.process === 'object' || typeof scope.require === 'function' || /\bElectron\//i.test(scope.navigator?.userAgent || '');
  if (electronSignal) return createDesktopAdapter(scope.smAutomation);
  return createWebAdapter(scope.location.origin);
}

export function createAppClient(adapter) {
  async function call(method) {
    try {
      const response = await adapter.app[method]();
      if (response && response.ok === true) return response;
      if (response && response.ok === false) return normalizeFailure(new Error(response.error?.message || 'Service unavailable'));
      return Object.freeze({ ok: true, data: response });
    } catch (error) {
      return normalizeFailure(error);
    }
  }
  return Object.freeze({
    runtime: adapter.runtime,
    app: Object.freeze({
      getInfo: () => call('getInfo'),
      getVersion: () => call('getVersion'),
      getHealth: () => call('getHealth')
    })
  });
}
