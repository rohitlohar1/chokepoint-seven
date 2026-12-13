import { describe, expect, it } from 'vitest';
import { chamber } from '../src/ui/assembly.js';
import { nextDecision } from '../src/ui/strategy-desk.js';

describe('Maritime Congress presentation', () => {
  const delegation = (id, del, vote) => ({ id, del, vote, name:id, code:id, isMe:id==='YOU', reason:'test' });
  it('renders one dot per delegate and forecasts a defeat on a tie', () => {
    const seats=[delegation('YOU',3,'AYE'),delegation('B',3,'NAY'),delegation('C',7,'ABSTAIN')];
    const html=chamber(seats,true);
    expect(html.match(/<circle /g)).toHaveLength(13);
    expect(html.match(/data-seat=/g)).toHaveLength(3);
    expect(html).toContain('AYE own');
    expect(html).toContain('>Fails<');
    expect(chamber([...seats,delegation('D',1,'AYE')],true)).toContain('>Passes<');
  });

  it('shows seat allocation without implying there is a vote when the floor is clear', () => {
    const html=chamber([delegation('YOU',4,'OPEN'),delegation('B',3,'OPEN')],false);
    expect(html).toContain('7 seats');
    expect(html).not.toContain('FORECAST');
  });

  it('prioritizes an unreviewed vote, then orders, unanswered treaties and review', () => {
    const u={state:{humanId:'A',congress:{floorMotion:{}},treatyOffers:[{id:'offer',partnerId:'A'}]},pickedOrders:[],treatyResponses:{}};
    expect(nextDecision(u).dest).toBe('FLOOR');
    u.ballotReviewed=true;
    expect(nextDecision(u).dest).toBe('ORDERS');
    u.pickedOrders=['invest','pact'];
    expect(nextDecision(u).dest).toBe('PORTS');
    u.treatyResponses.offer='ACCEPT';
    expect(nextDecision(u).dest).toBe('2');
  });
});
