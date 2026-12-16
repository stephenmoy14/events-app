/**
 * Who started the latest change to the filters: the filter form itself, or something else
 * (a filter chip's ×, "After work", "Show everything", the back button, a search).
 *
 * The form is never redrawn. When the form made the change, what's ticked on screen is already
 * the truth, so nothing is touched, however fast someone taps around and however late the
 * results come back. When something else made it, <FormSync> copies the page's new filters into
 * the same boxes, in place: no redraw, no jump, the sheet's scroll and open sections stay.
 */
let fromForm = false;

/** A change in the form (a tick, a radio, a date). */
export function markFormNav(_href?: string) {
  fromForm = true;
}
export const noteEdit = markFormNav;

/** Anything else that changes the page's filters. */
export function markOtherNav() {
  fromForm = false;
}

export function lastChangeFromForm(): boolean {
  return fromForm;
}
