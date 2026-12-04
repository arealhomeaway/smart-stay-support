import { describe, expect, it } from 'bun:test';
import { canCloseReview, reviewDoneCount, reviewStepsFrom, reviewTicketDescription } from '../guest-review-steps';
describe('Two-step guest review', () => {
  it('cannot close until responded', () => {
    expect(canCloseReview(reviewStepsFrom({ two_step: { responded: false, no_maintenance: true } }, null))).toBe(false);
  });
  it('cannot close when responded but maintenance not handled', () => {
    expect(canCloseReview(reviewStepsFrom({ two_step: { responded: true } }, null))).toBe(false);
  });
  it('closes after responding and No maintenance item', () => {
    expect(canCloseReview(reviewStepsFrom({ two_step: { responded: true, no_maintenance: true } }, null))).toBe(true);
  });
  it('closes after responding and a created ticket', () => {
    expect(canCloseReview(reviewStepsFrom({ two_step: { responded: true } }, 'ticket-1'))).toBe(true);
  });
  it('counts steps done out of two', () => {
    expect(reviewDoneCount(reviewStepsFrom({}, 'ticket-1'))).toBe(1);
  });
  it('adds (from guest review) to the ticket description', () => {
    expect(reviewTicketDescription('Shower drain is slow')).toBe('Shower drain is slow (from guest review)');
  });
});
