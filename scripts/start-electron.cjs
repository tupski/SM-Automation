const { spawn } = require('node:child_process');
const path = require('node:path');
const { startPreview, stopPreview } = require('./local-preview.cjs');

function launch(executable, args, { env = process.env, stdio = 'inherit', previewPort } = {}) {
  const childEnv = { ...env };
  for (const key of Object.keys(childEnv)) {
    if (['ELECTRON_RUN_AS_NODE', 'ELECTRON_NO_ATTACH_CONSOLE'].includes(key.toUpperCase())) {
      delete childEnv[key];
    }
  }

  const child = spawn(executable, args, {
    cwd: path.resolve(__dirname, '..'),
    env: childEnv,
    stdio,
  });
  let preview;
  try {
    preview = startPreview({ port: previewPort });
  } catch (error) {
    console.warn(`Browser preview unavailable: ${error.message}. Electron continues.`);
  }

  return new Promise((resolve) => {
    let shutdown;
    let timer;
    const closePreview = () => {
      stopPreview(preview);
      preview = undefined;
    };
    const stop = (signal) => {
      if (shutdown) return;
      shutdown = signal;
      closePreview();
      child.kill(signal);
      timer = setTimeout(() => child.kill('SIGKILL'), 3000);
      timer.unref();
    };
    const interrupt = () => stop('SIGINT');
    const terminate = () => stop('SIGTERM');
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', terminate);

    child.on('error', (error) => console.error('Electron process error:', error.message));
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      process.off('SIGINT', interrupt);
      process.off('SIGTERM', terminate);
      closePreview();
      if (signal && !shutdown) console.error(`Electron exited on signal ${signal}.`);
      resolve(shutdown ? (shutdown === 'SIGINT' ? 130 : 143) : code ?? 1);
    });
  });
}

if (require.main === module) {
  try {
    launch(require('electron'), ['.', ...process.argv.slice(2)]).then((code) => { process.exitCode = code; });
  } catch (error) {
    console.error('Could not launch Electron:', error.message);
    process.exitCode = 1;
  }
}

module.exports = { launch };
