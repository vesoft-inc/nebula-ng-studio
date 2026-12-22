import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { configureSession, hardenWebContents } from '../src/session.mjs';

const local = 'http://127.0.0.1:7001';
const other = 'http://127.0.0.1:7002';

test('both permission handlers only allow sanitized writes by the active Studio main frame', () => {
  let active = null;
  const session = new EventEmitter();
  session.setPermissionCheckHandler = (handler) => {
    session.check = handler;
  };
  session.setPermissionRequestHandler = (handler) => {
    session.request = handler;
  };
  configureSession(session, () => active, '/downloads');
  const write = 'clipboard-sanitized-write';
  function check(permission, url, isMainFrame, expected) {
    const details = { isMainFrame, requestingUrl: url + '/login' };
    let granted;
    session.request(
      {},
      permission,
      (allowed) => {
        granted = allowed;
      },
      details
    );
    assert.equal(granted, expected);
    assert.equal(session.check({}, permission, url, details), expected);
  }
  check(write, local, true, false);
  active = local;
  check(write, local, true, true);
  check(write, local, false, false);
  check(write, other, true, false);
  check('clipboard-read', local, true, false);
  assert.equal(session.check({}, write, other, { isMainFrame: true, requestingUrl: local }), false);
  active = other;
  check(write, local, true, false);
  check(write, other, true, true);
});

test('allows the login redirect but blocks redirects leaving Studio, including remote deployments', () => {
  const contents = new EventEmitter();
  contents.setWindowOpenHandler = () => {};
  const opened = [];
  let origin = local;
  hardenWebContents(
    contents,
    () => origin,
    async (url) => opened.push(url)
  );
  function blocked(event, url) {
    let prevented = false;
    contents.emit(event, {
      url,
      preventDefault() {
        prevented = true;
      },
    });
    return prevented;
  }
  assert.equal(blocked('will-redirect', local + '/login'), false);
  assert.equal(blocked('will-redirect', other), true);
  origin = 'https://studio.example.com';
  assert.equal(blocked('will-redirect', origin + '/login'), false);
  assert.equal(blocked('will-redirect', 'https://example.com'), true);
  assert.equal(blocked('will-navigate', 'file:///foo'), true);
  assert.deepEqual(opened, []);
  assert.equal(blocked('will-navigate', 'https://example.com'), true);
  assert.deepEqual(opened, ['https://example.com']);
});
