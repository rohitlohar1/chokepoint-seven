import { expect, it } from 'vitest';
import { BLOCS_DEF, STRAITS_DEF } from '../src/game/data.js';
import { colors, crest, passage } from '../src/ui/identity.js';
import { nextDecision } from '../src/ui/strategy-desk.js';

it('gives each nation its own palette and emblem and each route its own diagram', () => {
  const unique = (items, render) => new Set(items.map(item => render(item.id))).size;
  expect(unique(BLOCS_DEF, colors)).toBe(BLOCS_DEF.length);
  expect(unique(BLOCS_DEF, id => crest(id).split('<path')[1])).toBe(BLOCS_DEF.length);
  expect(unique(STRAITS_DEF, passage)).toBe(STRAITS_DEF.length);
  expect(STRAITS_DEF.every(item => passage(item.id))).toBe(true);
});

it('guides players from a pending ballot through offers and orders to review', () => {
  const u = {
    pickedOrders: [], treatyResponses: {},
    state: { humanId:'PRC', congress:{floorMotion:{}}, treatyOffers:[{partnerId:'PRC',id:'offer'}] }
  };
  expect(nextDecision(u).dest).toBe('FLOOR');
  u.ballotReviewed=true;
  expect(nextDecision(u).dest).toBe('ORDERS');
  u.pickedOrders.push('invest');
  expect(nextDecision(u).dest).toBe('PORTS');
  u.treatyResponses.offer='ACCEPT';
  expect(nextDecision(u).dest).toBe('ORDERS');
  u.pickedOrders.push('pact');
  expect(nextDecision(u).dest).toBe('2');
});
