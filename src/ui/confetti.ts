/** The same confetti in front of the plugin window, because pieces on the canvas pass behind it (rule 34a). */
import { burst, CONFETTI_COLORS } from '../shared/confetti.ts'

/** In milliseconds. */
const LIFE = 2600

/** Plays once, on a canvas that removes itself. */
export function windowConfetti(count = 44) {
  const canvas = document.createElement('canvas')
  canvas.className = 'confetti'
  canvas.setAttribute('aria-hidden', 'true')
  document.body.append(canvas)
  const g = canvas.getContext('2d')!
  const pieces = Array.from({ length: count }, (_, i) => ({
    left: i % 2 === 0,
    round: i % 5 === 0,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
    up: 0.75 + Math.random() * 0.6,
    across: 0.05 + Math.random() * 0.9,
    spin: (Math.random() - 0.5) * 16,
    turn: Math.random() * 6,
    sway: Math.random() * 6,
  }))
  const start = performance.now()

  const draw = (now: number) => {
    const t = (now - start) / LIFE
    if (t >= 1 || !canvas.isConnected) {
      canvas.remove()
      return
    }
    // The window can still be changing its height.
    const w = innerWidth
    const h = innerHeight
    const d = devicePixelRatio
    if (canvas.width !== w * d || canvas.height !== h * d) {
      canvas.width = w * d
      canvas.height = h * d
    }
    g.setTransform(d, 0, 0, d, 0, 0)
    g.clearRect(0, 0, w, h)
    const { rise, fall, opacity } = burst(t)
    g.globalAlpha = opacity
    for (const p of pieces) {
      const travel = p.across * w * (rise * 0.85 + t * 0.15)
      g.save()
      g.translate(
        (p.left ? travel : w - travel) + Math.sin(t * 9 + p.sway) * 6,
        h - p.up * h * rise + fall * fall * h * 1.7,
      )
      g.rotate(p.turn + p.spin * t)
      g.fillStyle = p.color
      if (p.round) {
        g.beginPath()
        g.arc(0, 0, 3.5, 0, 7)
        g.fill()
      } else g.fillRect(-2.5, -5.5, 5, 11)
      g.restore()
    }
    requestAnimationFrame(draw)
  }

  requestAnimationFrame(draw)
}
