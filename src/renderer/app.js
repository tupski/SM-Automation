const details = document.getElementById('app-version');

window.smAutomation.getAppInfo()
  .then(({ name, version }) => {
    details.textContent = `${name} · ${version}`;
  })
  .catch(() => {
    details.textContent = 'Application details unavailable';
  });
