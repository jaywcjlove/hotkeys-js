/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');

describe('Build output regression tests', () => {
  test('modifier flags start at false before any events', () => {
    const hotkeys = require('../dist/hotkeys-js.umd.cjs');
    for (const key of ['shift', 'ctrl', 'alt', 'option', 'control', 'cmd', 'command']) {
      expect(hotkeys[key]).toBe(false);
    }
  });

  test('ESM build should not contain CommonJS export mutation', () => {
    const esmPath = path.resolve(__dirname, '../dist/hotkeys-js.js');
    const esmOutput = fs.readFileSync(esmPath, 'utf8');

    expect(esmOutput).not.toContain('module.exports = hotkeys');
    expect(esmOutput).not.toContain('module.exports.default = hotkeys');
  });
});
