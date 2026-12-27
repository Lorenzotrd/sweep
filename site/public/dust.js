// The dust behind the title. The broom follows the pointer and sweeps it away.
const canvas = document.getElementById('dust')
const broom = document.getElementById('broom')
const pen = canvas.getContext('2d')
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const REACH = 62
const SIZE = 120
// Where the brush sits in the picture of the broom.
const BRUSH = { x: 36, y: 84 }
const PER_SPECK = 9000
const MOST = 170
const PASS_MS = 1900

let width = 0
let height = 0
let specks = []
let sparks = []
let last = 0
let passing = 0
let hand = null
const tip = { x: -200, y: 0, vx: 0, vy: 0, tilt: 0 }

const between = (low, high) => low + Math.random() * (high - low)
const speck = () => ({ x: between(0, width), y: between(0, height), r: between(1, 3.4), a: between(0.16, 0.5), vx: 0, vy: 0, phase: between(0, 6.3), age: 0 })
const wanted = () => Math.min(MOST, Math.round((width * height) / PER_SPECK))

function resize() {
  // On a phone the address bar comes and goes: only a real change of size counts.
  if (width === canvas.clientWidth && Math.abs(height - canvas.clientHeight) < 1) return
  const scale = Math.min(devicePixelRatio || 1, 2)
  width = canvas.clientWidth
  height = canvas.clientHeight
  canvas.width = width * scale
  canvas.height = height * scale
  pen.setTransform(scale, 0, 0, scale, 0, 0)
  specks = Array.from({ length: wanted() }, speck).map((one) => ({ ...one, age: 1 }))
  if (calm) draw(0)
}

function star(x, y, r) {
  pen.beginPath()
  pen.moveTo(x, y - r)
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) pen.quadraticCurveTo(x, y, x + dx * r, y + dy * r)
  pen.fill()
}

function draw(now) {
  pen.clearRect(0, 0, width, height)
  pen.fillStyle = '#d9fff6'
  for (const one of specks) {
    pen.globalAlpha = one.a * Math.min(1, one.age)
    pen.beginPath()
    pen.arc(one.x + Math.sin(now / 2600 + one.phase) * 5, one.y + Math.cos(now / 3100 + one.phase) * 5, one.r, 0, 6.3)
    pen.fill()
  }
  pen.fillStyle = '#ffd27d'
  for (const one of sparks) {
    pen.globalAlpha = Math.max(0, one.life)
    star(one.x, one.y, one.r * (0.5 + one.life))
  }
  pen.globalAlpha = 1
}

function sparkle(x, y, push = 0) {
  if (sparks.length < 120) sparks.push({ x, y, r: between(3, 8), vx: push * 0.25 + between(-40, 40), vy: between(-90, -10), life: 1 })
}

function sweep(step) {
  const speed = Math.hypot(tip.vx, tip.vy)
  specks = specks.filter((one) => {
    one.age += step
    one.x += one.vx * step
    one.y += one.vy * step
    one.vx *= 1 - 1.6 * step
    one.vy *= 1 - 1.6 * step
    if (speed > 60 && Math.hypot(one.x - tip.x, one.y - tip.y) < REACH) {
      one.vx = tip.vx * between(0.7, 1.2)
      one.vy = tip.vy * between(0.5, 1) + between(-60, 60)
      if (Math.random() < 0.22) { sparkle(one.x, one.y, tip.vx); return false }
    }
    return one.x > -20 && one.x < width + 20 && one.y > -20 && one.y < height + 20
  })
  // It always comes back, slowly.
  if (specks.length < wanted() && Math.random() < step * 5) specks.push(speck())
  sparks = sparks.filter((one) => {
    one.x += one.vx * step
    one.y += one.vy * step
    one.vy += 150 * step
    one.life -= step * 1.3
    return one.life > 0
  })
}

// One pass under the title when the page opens, before anyone moves.
function firstPass(now) {
  const share = (now - passing) / PASS_MS
  if (share >= 1) { passing = 0; broom.classList.remove('out'); return null }
  const eased = share < 0.5 ? 2 * share * share : 1 - 2 * (1 - share) ** 2
  return { x: -80 + eased * (width + 160), y: height * 0.44 + Math.sin(share * 9.4) * 46 }
}

function follow(step, now) {
  const goal = hand ?? (passing ? firstPass(now) : null)
  if (!goal) { tip.vx = 0; tip.vy = 0; return }
  const pull = Math.min(1, step * (hand ? 14 : 30))
  const [x, y] = [tip.x + (goal.x - tip.x) * pull, tip.y + (goal.y - tip.y) * pull]
  Object.assign(tip, { vx: (x - tip.x) / step, vy: (y - tip.y) / step, x, y })
  tip.tilt += (Math.max(-32, Math.min(32, tip.vx * 0.03)) - tip.tilt) * Math.min(1, step * 9)
  broom.style.transform = `translate(${x - BRUSH.x}px, ${y - BRUSH.y}px) rotate(${tip.tilt}deg)`
}

function tick(now) {
  const step = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
  last = now
  if (scrollY < height) { follow(step, now); sweep(step); draw(now) }
  requestAnimationFrame(tick)
}

function take(event) {
  const { clientX, clientY, target } = event
  // Out of the way of the form and of everything under the title.
  const busy = target instanceof Element && target.closest('form, #done, #elsewhere, .look, footer')
  const y = clientY + scrollY
  if (busy || y > height) { hand = null; if (!passing) broom.classList.remove('out'); return }
  if (!hand && !passing) Object.assign(tip, { x: clientX, y })
  passing = 0
  hand = { x: clientX, y }
  broom.classList.add('out')
}

broom.style.transformOrigin = `${SIZE * 0.72}px ${SIZE * 0.28}px`
addEventListener('resize', resize)
resize()
if (!calm) {
  addEventListener('pointermove', take, { passive: true })
  document.documentElement.addEventListener('pointerleave', () => { hand = null; broom.classList.remove('out') })
  addEventListener('sweep:party', () => { for (let i = 0; i < 70; i++) sparkle(width / 2 + between(-260, 260), height * 0.6 + between(-60, 60)) })
  last = performance.now()
  passing = last + 350
  Object.assign(tip, { x: -80, y: height * 0.44 })
  setTimeout(() => { if (passing) broom.classList.add('out') }, 350)
  requestAnimationFrame(tick)
}
