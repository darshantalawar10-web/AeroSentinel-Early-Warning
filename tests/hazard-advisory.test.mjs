import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it } from 'node:test';
import {
  HAZARD_IDS,
  HAZARD_SCENARIOS,
  HazardAdvisoryDetails,
  HazardAdvisorySimulator,
  hazardSelectionReducer,
} from '../src/components/overview/HazardAdvisorySimulator.tsx';

describe('Airfield & Tactical Hazard Advisory Simulator', () => {
  it('selects each configured hazard and returns deterministic simulation details', () => {
    for (const hazard of HAZARD_IDS.filter((hazardId) => hazardId !== 'NORMAL')) {
      const selected = hazardSelectionReducer('NORMAL', { type: 'select', value: hazard });

      assert.equal(selected, hazard);
      assert.ok(HAZARD_SCENARIOS[selected].scoreBoost > 0);
      assert.ok(HAZARD_SCENARIOS[selected].bottleneck.length > 0);
      assert.ok(HAZARD_SCENARIOS[selected].actions.length > 0);
    }

    const markup = renderToStaticMarkup(React.createElement(HazardAdvisorySimulator));
    for (const hazard of HAZARD_IDS) {
      assert.match(markup, new RegExp(`>${hazard}</option>`));
    }
    assert.match(markup, /not live airport data and not operational clearance/);
    assert.match(markup, /does not create or update dashboard alerts/);
  });

  it('resets the selected scenario to NORMAL and clears the simulated boost', () => {
    const selected = hazardSelectionReducer('NORMAL', {
      type: 'select',
      value: 'DRONE_ALERT',
    });

    assert.equal(
      hazardSelectionReducer(selected, { type: 'select', value: 'NORMAL' }),
      'NORMAL'
    );
    assert.equal(hazardSelectionReducer(selected, { type: 'reset' }), 'NORMAL');

    const markup = renderToStaticMarkup(
      React.createElement(HazardAdvisoryDetails, { hazard: 'NORMAL' })
    );
    assert.match(markup, /No additional simulated hazard is applied/);
    assert.match(markup, /\+0 points/);
    assert.doesNotMatch(markup, /Recommended human-reviewed actions/);
  });

  it('renders DENSE_FOG readiness checks without asserting compatibility', () => {
    const markup = renderToStaticMarkup(
      React.createElement(HazardAdvisoryDetails, { hazard: 'DENSE_FOG' })
    );

    assert.match(markup, /Readiness checks — authorized operator to verify/);
    assert.match(markup, /Windshield heating system status/);
    assert.match(markup, /MEL relief/);
    assert.match(markup, /CAT-III B capability/);
    assert.match(markup, /does not verify compatibility/);
  });
});
