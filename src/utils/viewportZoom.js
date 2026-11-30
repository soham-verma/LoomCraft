/**
 * Zoom helpers for pan/zoom viewports whose content is drawn with
 * `transform: translate(pan.x, pan.y) scale(zoom)` and `transform-origin: 0 0`.
 */

/**
 * Multiplicative zoom factor for one wheel event. Normalises line/page delta
 * modes to pixels, gives trackpad pinch (ctrl+wheel, small deltas) more gain,
 * and caps a single event so a coarse mouse notch can't jump too far.
 */
export function wheelZoomFactor(e, viewportHeight = 800) {
  let dy = e.deltaY
  if (e.deltaMode === 1) dy *= 16
  else if (e.deltaMode === 2) dy *= viewportHeight
  const gain = e.ctrlKey ? 0.01 : 0.0015
  const step = Math.max(-0.3, Math.min(0.3, -dy * gain))
  return Math.exp(step)
}

/**
 * Pan that keeps the content point under viewport point (x, y) fixed while the
 * zoom changes from `zoom` to `nextZoom`.
 */
export function panForZoomAround(zoom, pan, nextZoom, x, y) {
  const wx = (x - pan.x) / zoom
  const wy = (y - pan.y) / zoom
  return { x: x - wx * nextZoom, y: y - wy * nextZoom }
}
