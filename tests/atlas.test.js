import { describe, expect, it } from 'vitest';
import { layoutPins, syncChart } from '../src/ui/atlas.js';

function chartFixture() {
  const marker = { style: { left: '75%' } };
  const leaders = {};
  const chart = {
    clientWidth: 700, clientHeight: 337,
    querySelectorAll: () => [],
    querySelector: selector => selector === '.leaders' ? leaders : marker
  };
  const viewport = { clientWidth: 700, dataset: {}, scrollLeft: 0 };
  return { chart, viewport, marker };
}

describe('World chart navigation', () => {
  it('recenters when the viewport shrinks even if the map width stays fixed', () => {
    const { chart, viewport } = chartFixture();
    syncChart(chart, viewport, 'malacca');
    viewport.clientWidth = 340;
    syncChart(chart, viewport, 'malacca');
    expect(viewport.scrollLeft).toBe(355);
  });

  it('preserves manual panning until another strait is selected', () => {
    const { chart, viewport, marker } = chartFixture();
    viewport.clientWidth = 320;
    syncChart(chart, viewport, 'malacca');
    viewport.scrollLeft = 22;
    syncChart(chart, viewport, 'malacca');
    expect(viewport.scrollLeft).toBe(22);
    marker.style.left = '50%';
    syncChart(chart, viewport, 'suez');
    expect(viewport.scrollLeft).toBe(190);
  });

  it('refocuses when returning from a hidden map', () => {
    const { chart, viewport } = chartFixture();
    viewport.clientWidth = 320;
    syncChart(chart, viewport, 'malacca');
    chart.clientWidth = 0;
    viewport.scrollLeft = 0;
    syncChart(chart, viewport, 'malacca');
    chart.clientWidth = 700;
    syncChart(chart, viewport, 'malacca');
    expect(viewport.scrollLeft).toBe(365);
  });
});

it('projects capitals on the visible hemisphere and separates nearby sea labels', () => {
  const pin = dataset => ({
    dataset, offsetWidth:60, offsetHeight:20,
    style:{getPropertyValue:()=>''}, getAttribute:()=>null,
    hasAttribute:name=>name==='data-map-cap' && Boolean(dataset.mapCap)
  });
  const capital=pin({mapCap:'PRC'});
  const farSide=pin({mapCap:'NAU'});
  const strait=pin({pickStrait:'malacca'});
  const leaders={};
  const frame={
    clientWidth:420,clientHeight:380,
    querySelectorAll:()=>[capital,farSide,strait],
    querySelector:()=>leaders
  };
  layoutPins(frame,{PRC:[201,175],malacca:[200,174]});
  expect(capital.style.visibility).toBe('visible');
  expect(farSide.style.visibility).toBe('hidden');
  expect(strait.style.visibility).toBe('visible');
  expect(Math.abs(parseFloat(capital.style.top)-parseFloat(strait.style.top))).toBeGreaterThanOrEqual(20);
  layoutPins(frame,{NAU:[155,173]});
  expect(farSide.style.visibility).toBe('visible');
  expect(capital.style.visibility).toBe('hidden');
});
