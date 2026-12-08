// Tiny Web Audio sound layer. No asset files, no network requests, and every
// sound is triggered by a user gesture so browser autoplay rules are respected.
const STORAGE_KEY = 'worknoon-sound-enabled'

let enabled = readPreference()
let context = null

function readPreference() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function isSoundEnabled() {
  return enabled
}

export function setSoundEnabled(next) {
  enabled = Boolean(next)
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off')
  } catch {
    /* private mode / storage disabled */
  }
}

function audioContext() {
  if (!enabled || typeof window === 'undefined') return null
  const AudioCtor = window.AudioContext || window.webkitAudioContext
  if (!AudioCtor) return null
  if (!context) context = new AudioCtor()
  if (context.state === 'suspended') context.resume().catch(() => {})
  return context
}

function note(frequency, at, duration, { type = 'sine', gain = 0.032 } = {}) {
  const ctx = audioContext()
  if (!ctx) return
  const start = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const amp = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(frequency, start)
  amp.gain.setValueAtTime(0.0001, start)
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.012)
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  osc.connect(amp).connect(ctx.destination)
  osc.start(start)
  osc.stop(start + duration + 0.03)
}

function sequence(notes) {
  if (!enabled) return
  for (const [frequency, at, duration, options] of notes) {
    note(frequency, at, duration, options)
  }
}

export const sounds = {
  toggleOn() {
    sequence([[660, 0, 0.08], [880, 0.08, 0.12]])
  },
  check() {
    sequence([
      [520, 0, 0.045, { type: 'triangle', gain: 0.016 }],
      [700, 0.065, 0.045, { type: 'triangle', gain: 0.016 }]
    ])
  },
  decision(decision) {
    if (decision === 'Approved') {
      sequence([
        [523.25, 0, 0.1],
        [659.25, 0.1, 0.1],
        [783.99, 0.2, 0.18]
      ])
    } else if (decision === 'Denied') {
      sequence([
        [329.63, 0, 0.12, { type: 'triangle', gain: 0.026 }],
        [246.94, 0.13, 0.2, { type: 'triangle', gain: 0.026 }]
      ])
    } else {
      sequence([
        [440, 0, 0.09, { gain: 0.024 }],
        [554.37, 0.1, 0.14, { gain: 0.024 }]
      ])
    }
  },
  resolve() {
    sequence([
      [392, 0, 0.08],
      [523.25, 0.08, 0.08],
      [659.25, 0.16, 0.08],
      [783.99, 0.24, 0.22]
    ])
  },
  error() {
    sequence([[180, 0, 0.16, { type: 'sawtooth', gain: 0.018 }]])
  }
}
