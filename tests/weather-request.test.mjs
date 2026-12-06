import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWeatherRequestPath } from '../src/services/weatherRequest.ts';

test('weather requests only include live=true when explicitly enabled', () => {
  assert.equal(createWeatherRequestPath('VOBL'), '/weather?airport=VOBL');
  assert.equal(
    createWeatherRequestPath('VOBL', true),
    '/weather?airport=VOBL&live=true'
  );
  assert.equal(createWeatherRequestPath(undefined, true), '/weather?live=true');
});
