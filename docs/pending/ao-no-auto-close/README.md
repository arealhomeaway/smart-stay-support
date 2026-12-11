# ao-no-auto-close
Why Rachel's "Review the guest-ready assessment and make-ready plan" (A03) closed: A03 is an owner-needed card, so on unlock
(Nov 25) it got a deadline (Nov 30 5 PM Central) and an ARHA cutoff; the 5-minute ao_process_clocks pass closed it at the cutoff
(Dec 1 9 AM Central) as "Owner opportunity expired, ARHA completed". The earlier unlock fixes covered locks, not this clock.

Apply: ao_process_clocks never expires or closes a card (one reminder stays, worded "This item is waiting on you.");
reopens 12 auto-closed cards on 5 real homes (Rachel's A03 plus 11 others) with no deadline, no notice, one audit row each.
Demo home cards are not touched. Preflight expects 12,0. Undo: previous-ao_process_clocks.sql then undo.sql.
Approval phrase: Approved: apply ao-no-auto-close
