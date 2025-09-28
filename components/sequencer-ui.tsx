"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Redo2, Undo2, Piano, Drum, Guitar, Bell, AudioWaveformIcon as Waveform, Music4, AudioLines, Library, Settings2, Volume2, Plus, Eraser } from 'lucide-react'

// Dimensions for pixel-perfect alignment
const LEFT_COL_WIDTH = 72 // px
const HEADER_H = 44 // px - header ruler height inside the grid section
const ROW_H = 64 // px - track row height
const COLS = 16

type Grid = boolean[][]

type Track = {
  name: string
  icon: React.ComponentType<{ className?: string }>
}

const TRACKS: Track[] = [
  { name: "Lead", icon: Piano },
  { name: "Drums", icon: Drum },
  { name: "Guitar", icon: Guitar },
  { name: "Bell", icon: Bell },
  { name: "Wave", icon: Waveform },
  { name: "Arp", icon: Music4 },
  { name: "FX", icon: AudioLines },
  { name: "Keys", icon: Library },
  { name: "Aux", icon: Settings2 },
  { name: "Bass", icon: Volume2 },
]

const ROWS = TRACKS.length

function cloneGrid(g: Grid): Grid {
  return g.map((r) => [...r])
}
function createEmptyGrid(): Grid {
  return Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => false))
}
function createSeededGrid(): Grid {
  const g = createEmptyGrid()
  const seeds: Array<[number, number]> = [
    [0, 3],
    [0, 4],
    [1, 1],
    [1, 5],
    [2, 7],
    [3, 2],
    [3, 9],
    [4, 4],
    [5, 11],
    [6, 0],
    [6, 6],
    [7, 5],
    [8, 13],
    [9, 7],
  ]
  seeds.forEach(([r, c]) => {
    if (r < ROWS && c < COLS) g[r][c] = true
  })
  return g
}

export default function SequencerUI() {
  // Transport
  const [isPlaying, setIsPlaying] = useState(false)
  const [bpm, setBpm] = useState(140)
  const [elapsed, setElapsed] = useState(0)

  // Pattern
  const [grid, setGrid] = useState<Grid>(() => createSeededGrid())
  const [history, setHistory] = useState<Grid[]>([])
  const [future, setFuture] = useState<Grid[]>([])
  const [hoverRow, setHoverRow] = useState<number | null>(null)

  // Playback position
  const [currentStep, setCurrentStep] = useState(0)
  const [playheadProgress, setPlayheadProgress] = useState(0) // 0..1 within a step

  // WebAudio
  const audioCtxRef = useRef<AudioContext | null>(null)
  const nextNoteTimeRef = useRef(0) // AudioContext time in seconds
  const schedulerIdRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)
  const startedAtRef = useRef<number | null>(null)
  const totalElapsedRef = useRef(0)

  // Sample bank (decoded buffers) — one slot per row
  // Put your files under /public/samples and adjust URLs below; we fallback to synth if a buffer is missing.
  const SAMPLE_URLS = useRef<(string | null)[]>([
    "/samples/lead.mp3",
    "/samples/drums.mp3",
    "/samples/guitar.mp3",
    "/samples/bell.mp3",
    "/samples/wave.mp3",
    "/samples/arp.mp3",
    "/samples/fx.mp3",
    "/samples/keys.mp3",
    "/samples/aux.mp3",
    "/samples/bass.mp3",
  ])
  const sampleBuffersRef = useRef<(AudioBuffer | null)[]>(Array(ROWS).fill(null))
  const samplesLoadedRef = useRef(false)

  const secondsPerStep = useMemo(() => 60 / bpm / 4, [bpm]) // 16 steps per bar

  // Center pill: timer text
  const timeText = useMemo(() => {
    const s = elapsed % 60
    const m = Math.floor(elapsed / 60) % 60
    const h = Math.floor(elapsed / 3600)
    const pad = (n: number) => n.toString().padStart(2, "0")
    return `${pad(h)}:${pad(m)}:${pad(s)}`
  }, [elapsed])

  // Meter bars while playing; dashed idle when stopped
  const [meter, setMeter] = useState<number[]>(() => Array.from({ length: 14 }, (_, i) => (i % 4) + 1))
  useEffect(() => {
    if (!isPlaying) return
    const id = setInterval(() => {
      setMeter((prev) => {
        const n = [...prev.slice(1), prev[0]]
        return n
      })
    }, Math.max(120, 60000 / Math.max(60, bpm)) / 2)
    return () => clearInterval(id)
  }, [isPlaying, bpm])

  // Elapsed timer updates during play
  useEffect(() => {
    if (!isPlaying) return
    const id = setInterval(() => {
      let base = totalElapsedRef.current
      if (startedAtRef.current) base += (Date.now() - startedAtRef.current) / 1000
      setElapsed(Math.floor(base))
    }, 250)
    return () => clearInterval(id)
  }, [isPlaying])

  const ensureAudioContext = useCallback(async () => {
    if (audioCtxRef.current) return audioCtxRef.current
    const AC = window.AudioContext || (window as typeof window & { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC()
    audioCtxRef.current = ctx
    return ctx
  }, [])

  // Load and decode samples once (after first user gesture)
  const loadSamplesOnce = useCallback(async () => {
    if (samplesLoadedRef.current) return
    const ctx = await ensureAudioContext()
    const urls = SAMPLE_URLS.current
    await Promise.all(
      urls.map(async (url, idx) => {
        if (!url) return
        try {
          const res = await fetch(url)
          if (!res.ok) throw new Error(`Failed to load: ${url}`)
          const arr = await res.arrayBuffer()
          const buffer = await ctx.decodeAudioData(arr)
          sampleBuffersRef.current[idx] = buffer
        } catch (e) {
          // Keep null; we'll synthesize for this row
          console.warn("Sample load error:", e)
        }
      }),
    )
    samplesLoadedRef.current = true
  }, [ensureAudioContext])

  // Simple synthesized instruments (fallbacks) per row
  const playSynth = useCallback((row: number, time: number) => {
    const ctx = audioCtxRef.current
    if (!ctx) return
    const master = ctx.createGain()
    master.gain.value = 0.9
    master.connect(ctx.destination)

    const env = (g: GainNode, t: number, a = 0.001, d = 0.06, s = 0.0001, r = 0.16) => {
      g.gain.cancelScheduledValues(t)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(1, t + a)
      g.gain.linearRampToValueAtTime(s, t + a + d)
      g.gain.linearRampToValueAtTime(0, t + a + d + r)
    }

    const tone = (freq: number, type: OscillatorType, dur: number) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, time)
      env(g, time, 0.002, 0.08, 0.001, Math.min(0.25, dur))
      osc.connect(g).connect(master)
      osc.start(time)
      osc.stop(time + dur)
    }

    const kick = () => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = "sine"
      osc.frequency.setValueAtTime(160, time)
      osc.frequency.exponentialRampToValueAtTime(50, time + 0.15)
      env(g, time, 0.001, 0.04, 0.0001, 0.15)
      osc.connect(g).connect(master)
      osc.start(time)
      osc.stop(time + 0.3)
    }

    const snare = () => {
      const len = ctx.sampleRate * 0.2
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
      const src = ctx.createBufferSource()
      src.buffer = buffer
      const bp = ctx.createBiquadFilter()
      bp.type = "bandpass"
      bp.frequency.setValueAtTime(1800, time)
      const g = ctx.createGain()
      env(g, time, 0, 0.06, 0.0001, 0.12)
      src.connect(bp).connect(g).connect(master)
      src.start(time)
      src.stop(time + 0.2)
    }

    const hat = () => {
      const len = ctx.sampleRate * 0.05
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
      const src = ctx.createBufferSource()
      src.buffer = buffer
      const hp = ctx.createBiquadFilter()
      hp.type = "highpass"
      hp.frequency.setValueAtTime(6000, time)
      const g = ctx.createGain()
      env(g, time, 0, 0.02, 0.0001, 0.06)
      src.connect(hp).connect(g).connect(master)
      src.start(time)
      src.stop(time + 0.07)
    }

    // Map rows to simple synth fallback
    switch (row) {
      case ROWS - 1:
        kick()
        break
      case 2:
        snare()
        break
      case 4:
        hat()
        break
      default: {
        const freqs = [880, 660, 523.25, 392, 349.23, 261.63, 207.65, 311]
        const f = freqs[row % freqs.length]
        const types: OscillatorType[] = ["sine", "triangle", "sawtooth", "square"]
        tone(f, types[row % types.length], 0.28)
      }
    }
  }, [])

  // Unified instrument trigger: prefer sample buffer, fallback to synth
  const playInstrument = useCallback(
    (row: number, time: number) => {
      const ctx = audioCtxRef.current
      const buffer = sampleBuffersRef.current[row]
      if (ctx && buffer) {
        const src = ctx.createBufferSource()
        src.buffer = buffer
        const gain = ctx.createGain()
        gain.gain.value = 0.9
        src.connect(gain).connect(ctx.destination)
        src.start(time)
        return
      }
      // Fallback
      playSynth(row, time)
    },
    [playSynth],
  )

  // Scheduler (accurate audio clock + UI playhead)
  const schedule = useCallback(() => {
    const ctx = audioCtxRef.current
    if (!ctx) return
    const scheduleAheadTime = 0.1 // seconds
    const lookahead = 25 // ms

    const tick = () => {
      const now = ctx.currentTime
      while (nextNoteTimeRef.current < now + scheduleAheadTime) {
        const step = Math.floor((nextNoteTimeRef.current / secondsPerStep) % COLS)
        setCurrentStep(step)
        for (let r = 0; r < ROWS; r++) if (grid[r][step]) playInstrument(r, nextNoteTimeRef.current)
        nextNoteTimeRef.current += secondsPerStep
      }
      schedulerIdRef.current = window.setTimeout(tick, lookahead)
    }

    const animate = () => {
      const now = ctx.currentTime
      const curStart = nextNoteTimeRef.current - secondsPerStep
      const prog = Math.min(1, Math.max(0, (now - curStart) / secondsPerStep))
      setPlayheadProgress(prog)
      rafRef.current = requestAnimationFrame(animate)
    }

    if (schedulerIdRef.current == null) schedulerIdRef.current = window.setTimeout(tick, 0)
    if (rafRef.current == null) rafRef.current = requestAnimationFrame(animate)
  }, [grid, playInstrument, secondsPerStep])

  const stopScheduler = useCallback(() => {
    if (schedulerIdRef.current != null) {
      clearTimeout(schedulerIdRef.current)
      schedulerIdRef.current = null
    }
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  const handlePlayPause = useCallback(async () => {
    if (isPlaying) {
      // pause
      stopScheduler()
      setIsPlaying(false)
      if (startedAtRef.current) {
        totalElapsedRef.current += (Date.now() - startedAtRef.current) / 1000
        startedAtRef.current = null
      }
      return
    }
    // play
    const ctx = await ensureAudioContext()
    if (ctx.state === "suspended") await ctx.resume()
    await loadSamplesOnce() // ensure samples are decoded on first play
    startedAtRef.current = Date.now()
    setIsPlaying(true)
    nextNoteTimeRef.current = ctx.currentTime + 0.02
    schedule()
  }, [ensureAudioContext, isPlaying, loadSamplesOnce, schedule, stopScheduler])

  // Restart timing when BPM changes during play
  useEffect(() => {
    if (!isPlaying) return
    stopScheduler()
    ;(async () => {
      const ctx = await ensureAudioContext()
      nextNoteTimeRef.current = ctx.currentTime + 0.02
      schedule()
    })()
  }, [bpm, ensureAudioContext, isPlaying, schedule, stopScheduler])

  // Grid editing and history
  const toggleCell = useCallback(
    (r: number, c: number) => {
      setHistory((h) => [...h, cloneGrid(grid)])
      setFuture([])
      setGrid((g) => {
        const n = cloneGrid(g)
        n[r][c] = !n[r][c]
        return n
      })
    },
    [grid],
  )
  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h
      const prev = h[h.length - 1]
      setFuture((f) => [cloneGrid(grid), ...f])
      setGrid(cloneGrid(prev))
      return h.slice(0, -1)
    })
  }, [grid])
  const redo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f
      const next = f[0]
      setHistory((h) => [...h, cloneGrid(grid)])
      setGrid(cloneGrid(next))
      return f.slice(1)
    })
  }, [grid])

  const clearAll = useCallback(() => {
    setHistory((h) => [...h, cloneGrid(grid)])
    setFuture([])
    setGrid(createEmptyGrid())
  }, [grid])

  // UI meter content for the pill
  const PillCenter = (
    <>
      <span className="tabular-nums text-xs md:text-sm opacity-90">{timeText}</span>
      <div className="mx-3 flex min-w-[88px] items-center">
        {isPlaying ? (
          <div className="flex items-end gap-0.5" aria-label="Level meter">
            {meter.map((h, i) => (
              <span
                key={i}
                className="w-1.5 rounded-sm bg-white/90"
                style={{ height: `${h * 6 + 6}px` }}
                aria-hidden="true"
              />
            ))}
          </div>
        ) : (
          <div className="h-[2px] w-28 rounded bg-white/30">
            <div className="h-[2px] w-full bg-gradient-to-r from-white/0 via-white/80 to-white/0 [mask-image:repeating-linear-gradient(90deg,#000_0_6px,transparent_6px_12px)]" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-1 text-xs md:text-sm">
        <span className="opacity-70">BPM</span>
        <span className="tabular-nums font-semibold">{bpm}</span>
        <div className="ml-1 hidden items-center gap-1 md:flex">
          <Button
            variant="secondary"
            size="sm"
            className="h-6 rounded-md bg-white/10 text-white hover:bg-white/20"
            onClick={() => setBpm((b) => Math.max(20, b - 1))}
            aria-label="Decrease BPM"
          >
            {"–"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="h-6 rounded-md bg-white/10 text-white hover:bg-white/20"
            onClick={() => setBpm((b) => Math.min(300, b + 1))}
            aria-label="Increase BPM"
          >
            {"+"}
          </Button>
        </div>
      </div>
    </>
  )

  return (
    <div className="rounded-3xl border border-neutral-200 shadow-sm">
      {/* Top toolbar (transport on the left, pill centered, actions on right) */}
      <div className="flex items-center gap-3 px-4 py-3 md:px-6 md:py-4">
        {/* Transport control: square when playing (pause), rounded triangle when stopped (play) */}
        <button
          onClick={handlePlayPause}
          aria-label={isPlaying ? "Pause" : "Play"}
          aria-pressed={isPlaying}
          className="relative grid h-6 w-6 place-items-center md:h-7 md:w-7"
        >
          {isPlaying ? (
            // Pause: solid orange rounded square
            <span
              aria-hidden="true"
              className="block rounded-[5px] bg-orange-500 shadow-[0_1px_1px_rgba(0,0,0,0.06)]"
              style={{ width: 16, height: 16 }}
            />
          ) : (
            // Play: solid orange slightly-rounded triangle (no box/stroke)
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" className="block">
              <path d="M4 3 L4 13 L13 8 Z" fill="#f97316" />
              {/* tiny mask for softened tip */}
              <circle cx="13" cy="8" r="0.5" fill="#f97316" />
            </svg>
          )}
          <span className="sr-only">{isPlaying ? "Pause" : "Play"}</span>
        </button>

        {/* Center pill */}
        <div className="mx-auto flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2 text-white md:gap-4 md:px-6 md:py-3">
          {PillCenter}
        </div>

        {/* Right-side actions: Clear, Undo, Redo */}
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={clearAll} aria-label="Clear all beats" title="Clear all beats">
            <Eraser className="h-4 w-4 text-neutral-600" />
          </Button>
          <Button variant="ghost" size="icon" onClick={undo} disabled={history.length === 0} aria-label="Undo">
            <Undo2 className="h-4 w-4 text-neutral-600" />
          </Button>
          <Button variant="ghost" size="icon" onClick={redo} disabled={future.length === 0} aria-label="Redo">
            <Redo2 className="h-4 w-4 text-neutral-600" />
          </Button>
        </div>
      </div>

      {/* Divider below toolbar */}
      <div className="h-px w-full bg-neutral-200" />

      {/* Main area: two columns (left rail + grid), multiple synchronized rows */}
      <div
        className="grid"
        style={{
          gridTemplateColumns: `${LEFT_COL_WIDTH}px 1fr`,
        }}
      >
        {/* LEFT COLUMN */}
        <div className="relative">
          {/* Header cell for TRACKS (aligned to grid header height) */}
          <div className="relative flex items-center border-b border-r border-neutral-200 px-3" style={{ height: `${HEADER_H}px` }}>
            <span className="text-[11px] font-medium tracking-[0.14em] text-neutral-500">{"TRACKS"}</span>
          </div>

          {/* Track rows perfectly aligned to the grid rows */}
          <div>
            {TRACKS.map((t, r) => {
              const Icon = t.icon
              return (
                <div
                  key={t.name + r}
                  className={cn(
                    "grid place-items-center border-b border-r border-neutral-200",
                    r % 2 === 0 ? "bg-white" : "bg-neutral-100/60",
                  )}
                  style={{ height: `${ROW_H}px` }}
                >
                  <div className="grid h-10 w-10 place-items-center rounded-md border border-neutral-200 bg-white text-neutral-700 shadow-sm">
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
              )
            })}

            {/* Bottom add track button aligned under rows */}
            <div className="flex items-center justify-center border-r border-neutral-200 py-3">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-full border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100"
                aria-label="Add track"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (Grid ruler + rows) */}
        <div className="relative">
          {/* Vertical columns overlay for precise column grid (under content) */}
          <div
            className="pointer-events-none absolute inset-0 z-0"
            aria-hidden="true"
            style={{
              backgroundImage: "linear-gradient(to right, rgba(0,0,0,0.05) 1px, transparent 1px)",
              backgroundSize: `${100 / COLS}% 100%`,
              backgroundRepeat: "repeat",
            }}
          />

          {/* Header ruler row (aligned to left header) */}
          <div className="relative flex items-center border-b border-neutral-200 px-3 text-[11px] text-neutral-400" style={{ height: `${HEADER_H}px` }}>
            <span className="mr-4">{"1"}</span>
            {/* faint dots across to imply subdivisions */}
            <div className="h-[2px] flex-1 rounded bg-neutral-200/40 [mask-image:repeating-linear-gradient(90deg,#000_0_4px,transparent_4px_16px)]" />
          </div>

          {/* PLAYHEAD spanning only the rows area (not the header) */}
          <Playhead topOffset={HEADER_H} height={ROW_H * ROWS} currentStep={currentStep} progress={playheadProgress} />

          {/* Rows: one container per track, alternating stripes, with precise cell grid inside */}
          <div>
            {Array.from({ length: ROWS }).map((_, r) => {
              return (
                <div
                  key={`row-${r}`}
                  className={cn(r % 2 === 0 ? "bg-white" : "bg-neutral-100/60")}
                  style={{ height: `${ROW_H}px` }}
                  onMouseEnter={() => setHoverRow(r)}
                  onMouseLeave={() => setHoverRow(null)}
                >
                  {/* Optional hover highlight of the row */}
                  <div className={cn("relative h-full w-full", hoverRow === r && "bg-neutral-900/[.03]")}>
                    <div className="relative grid h-full w-full z-10" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
                      {Array.from({ length: COLS }).map((_, c) => {
                        const active = grid[r][c]
                        const isCurrent = isPlaying ? c === currentStep : false
                        const isPast = isPlaying ? c < currentStep : false

                        return (
                          <button
                            key={`${r}-${c}`}
                            onClick={() => toggleCell(r, c)}
                            aria-pressed={active}
                            aria-label={`Toggle note at row ${r + 1}, column ${c + 1}`}
                            className="relative flex items-center justify-center"
                          >
                            {/* Note visuals */}
                            <span
                              className={cn(
                                "block rounded-full transition-colors shadow-[0_1px_0_0_rgba(0,0,0,0.06),0_8px_20px_-12px_rgba(0,0,0,0.35)]",
                                active
                                  ? isCurrent
                                    ? "bg-orange-500"
                                    : isPast
                                    ? "bg-orange-500/40"
                                    : "bg-white"
                                  : "bg-transparent shadow-none",
                              )}
                              style={{
                                width: ROW_H - 20,
                                height: ROW_H - 20,
                              }}
                            />
                            {/* Hover preview dot for inactive cell */}
                            {!active && (
                              <span
                                className="absolute rounded-full bg-neutral-900/5 opacity-0 transition-opacity"
                                style={{
                                  width: ROW_H - 20,
                                  height: ROW_H - 20,
                                }}
                              />
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

// Vertical playhead line constrained to rows area
function Playhead({
  topOffset,
  height,
  currentStep,
  progress,
}: {
  topOffset: number
  height: number
  currentStep: number
  progress: number
}) {
  const leftPct = ((currentStep + progress) / COLS) * 100
  return (
    <div
      className="pointer-events-none absolute w-[2px] bg-orange-500/90 shadow-[0_0_0_1px_rgba(251,146,60,0.25)]"
      style={{ top: `${topOffset}px`, height: `${height}px`, left: `${leftPct}%` }}
      aria-hidden="true"
    >
      <div className="absolute -bottom-3 left-1/2 h-5 w-5 -translate-x-1/2 rounded-full bg-orange-500 shadow-md" />
    </div>
  )
}
