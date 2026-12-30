/** True only when the page address has `view=compare` (the side-by-side page). Any other value shows the single map. */
export function isCompareView(search: string): boolean {
  return new URLSearchParams(search).get('view') === 'compare'
}
