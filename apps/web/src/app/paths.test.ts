import { describe, expect, it } from 'vitest';
import { loginPath, loginReturnPath, toAppPath, toBrowserPath } from './paths';

describe('login return location', () => {
  it.each(['', '/', '/studio', '/studio/'])('round-trips query and hash under basename %j', async (basename) => {
    const prefix = basename.replace(/\/$/, '');
    const returnTo = `${prefix}/explorer/snapshots/example?mode=test#node-1`;
    const path = loginPath(toAppPath(returnTo, basename));
    const url = new URL(toBrowserPath(path, basename), 'https://studio.example');
    expect(toBrowserPath(loginReturnPath(url.search, basename), basename)).toBe(returnTo);
  });

  it('accepts old redirects that include the deployment prefix without duplicating it', () => {
    expect(loginReturnPath('?redirect=%2Fstudio%2Fconsole', '/studio')).toBe('/console');
    expect(toAppPath('/studio-other/console', '/studio')).toBe('/studio-other/console');
  });

  it.each(['https://other.example/path', '//other.example/path', '/\\other.example/path', '/login?redirect=/'])(
    'falls back to Console for a non-application or login target %j',
    (path) => expect(loginReturnPath(`?redirect=${encodeURIComponent(path)}`, '/studio')).toBe('/console')
  );

  it('restores the browser fragment carried across the HTTP login redirect', () => {
    expect(loginReturnPath('?redirect=%2Fstudio%2Fconsole%3Fq%3D1', '/studio', '#row')).toBe('/console?q=1#row');
    expect(loginReturnPath('?redirect=%2Fconsole%23first', '', '#second')).toBe('/console#first');
  });

  it.each(['/studio/../other', '/studio/%2e%2e/other', '/studio//other', '/studio/api-studio/health'])(
    'falls back to Console for invalid target %s',
    (path) => expect(loginReturnPath('?redirect=' + encodeURIComponent(path), '/studio')).toBe('/console')
  );

  it('does not wrap a login page in another login redirect', () => {
    expect(loginPath('/login?redirect=%2Fconsole')).toBe('/login');
    expect(loginPath('/LOGIN/')).toBe('/login');
  });
});
