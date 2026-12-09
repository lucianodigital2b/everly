// Size of the floating nav pill in app/(tabs)/_layout.tsx. Screens that pin a
// CTA to the bottom use these to keep it clear of the bar.
export const TAB_SLOT = 42;
export const TAB_PILL_PAD = 7;
export const TAB_PILL_H = TAB_PILL_PAD * 2 + TAB_SLOT;
// Gap between the bar and the bottom safe area inset.
export const TAB_BAR_GAP = 14;
// Space the bar takes above the bottom safe area inset.
export const TAB_BAR_CLEARANCE = TAB_BAR_GAP + TAB_PILL_H;
