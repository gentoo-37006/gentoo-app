/** Where the "reload to update" banner may appear. Not on the Driver Station:
 *  a banner over the controls, or a reload, must not happen mid-match. */
export function canOfferUpdate(pathname: string) {
  return pathname !== '/driver-station';
}
