/**
 * The strip across the top of every page saying the Hub is closed (built 4 December 2026, Shan's
 * request; wording approved by Shan word for word). Change the dates or the words here only.
 *
 * - `showFrom` / `hideFrom` are moments in South African time (+02:00). The strip shows from
 *   `showFrom` and hides by itself at `hideFrom` - checked in the visitor's browser, since the site
 *   is not rebuilt on the day. A build made after `hideFrom` leaves the strip out altogether.
 * - `hideFrom` is the day they reopen: closed "to 4 January" means open again on the 4th.
 * - A visitor who closes it with x won't see it again for this closure (the key includes the date,
 *   so the next notice shows afresh).
 * - To switch it off early, set `enabled` to false.
 */
export const closureNotice = {
	enabled: true,
	message: "We're closed from 11 December to 4 January. Wishing you a happy festive season!",
	showFrom: "2026-12-01T00:00:00+02:00",
	hideFrom: "2027-01-04T00:00:00+02:00",
};

export const closureNoticeKey = `closure-notice-dismissed:${closureNotice.hideFrom.slice(0, 10)}`;

/** True at build time while the notice could still be shown; false once it has ended. */
export function closureNoticeBuilt(now = Date.now()): boolean {
	return closureNotice.enabled && now < Date.parse(closureNotice.hideFrom);
}
