/** Returns a mouse event at a place on the page, with the left button held. */
export function mouse(
  type: string,
  x: number,
  y: number,
  more: { button?: number; buttons?: number } = {},
): MouseEvent {
  const event = new Event(type, { cancelable: true });
  return Object.assign(event as MouseEvent, {
    clientX: x,
    clientY: y,
    button: 0,
    buttons: 1,
    ...more,
  });
}
