import { expect, it } from 'vitest';
import { HttpResCode } from '../contracts/constants.js';
import { parseResponseBody } from './response.js';

it.each(['application/json', ' Application/JSON ; charset=UTF-8'])('reads JSON with media type %s', (type) => {
  const body = parseResponseBody('{"id":9223372036854775807}', type, 200) as { id: { toString(): string } };
  expect(body.id.toString()).toBe('9223372036854775807');
  expect(parseResponseBody('{"code":401,"message":"expired"}', type, 401)).toEqual({ code: 401, message: 'expired' });
  expect(parseResponseBody('invalid', type, 200)).toMatchObject({ code: HttpResCode.ErrUnknown, data: 'invalid' });
});

it('preserves non-JSON bodies and HTTP errors', () => {
  expect(parseResponseBody('plain', undefined, 200)).toEqual({ code: 0, data: 'plain' });
  expect(parseResponseBody('<html/>', 'text/html; charset=utf-8', 502)).toEqual({ code: 502, message: '<html/>' });
});
