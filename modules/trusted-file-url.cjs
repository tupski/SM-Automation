'use strict';

function matchesTrustedFileUrl(actual, expected, platform = process.platform) {
  if (actual === expected) return true;
  if (platform !== 'win32' || typeof actual !== 'string') return false;

  const drivePrefix = /^file:\/\/\/[A-Za-z]:\//;
  if (!drivePrefix.test(expected) || !drivePrefix.test(actual)) return false;

  // Chromium and Node can serialize the same Windows drive with different casing.
  const normalizeDrive = url => url.replace(/^(file:\/\/\/)([A-Za-z]):\//, (_, prefix, drive) => `${prefix}${drive.toUpperCase()}:/`);
  return normalizeDrive(actual) === normalizeDrive(expected);
}

module.exports = { matchesTrustedFileUrl };
