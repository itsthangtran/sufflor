import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { availableParallelism } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { helperFile } from '../../shared/platform'

/**
 * whisper-server (whisper.cpp, built by scripts/native.sh) on 127.0.0.1 with a random port.
 * It starts the first time something asks for its address; asr/index.ts stops it a while after the last meeting, and on quit.
 */
export function whisperServerPath(): string {
  const file = helperFile('whisper')
  const candidates = [
    process.resourcesPath && join(process.resourcesPath, 'bin', file),
    join(__dirname, '../../resources/bin', file),
    join(__dirname, '../../../resources/bin', file),
    join(__dirname, '../../../../resources/bin', file),
  ].filter((x): x is string => !!x)
  return candidates.find((c) => existsSync(c)) ?? candidates.at(-1)!
}

const VAD_MODEL = 'ggml-silero-v6.2.0.bin'
/**
 * Silero VAD (scripts/native.sh fetches it, pinned with a sha256): whisper-server reads only the stretches with speech,
 * so a click or a notification on a quiet track is never made into words. Undefined when it is not there (a dev build
 * before native.sh ran): whisper reads everything, as before.
 */
export function vadModelPath(): string | undefined {
  const candidates = [
    process.resourcesPath && join(process.resourcesPath, 'vad', VAD_MODEL),
    join(__dirname, '../../resources/vad', VAD_MODEL),
    join(__dirname, '../../../resources/vad', VAD_MODEL),
    join(__dirname, '../../../../resources/vad', VAD_MODEL),
  ].filter((x): x is string => !!x)
  return candidates.find((c) => existsSync(c))
}
const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const s = createServer()
  s.once('error', reject)
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)) })
})

/** Parakeet's server (native/parakeet-server), next to whisper-server: the same whisper.cpp, its parakeet.h */
export function parakeetServerPath(): string {
  const file = helperFile('parakeet')
  const candidates = [
    process.resourcesPath && join(process.resourcesPath, 'bin', file),
    join(__dirname, '../../resources/bin', file),
    join(__dirname, '../../../resources/bin', file),
    join(__dirname, '../../../../resources/bin', file),
  ].filter((x): x is string => !!x)
  return candidates.find((c) => existsSync(c)) ?? candidates.at(-1)!
}

/** How a left-over process is looked up and killed; tests stand in for it */
export type ProcessLookup = { name(pid: number): string | null; kill(pid: number): void }
const realLookup: ProcessLookup = {
  name: (pid) => { try { return execFileSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' }).trim() || null } catch { return null } },
  kill: (pid) => { try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ } },
}

/** the speech programs Sufflor starts: a left-over one of either is cleaned up */
const SERVERS = ['whisper-server', 'parakeet-server']
/**
 * A whisper-server (or parakeet-server) left over from a Sufflor that was killed would hold memory and a port forever.
 * The pid file names it; it is killed only if that pid is still a program called that (pids get reused).
 */
export function killStale(pidFile: string, deps: ProcessLookup = realLookup) {
  let pid = NaN
  try { pid = Number(readFileSync(pidFile, 'utf8').trim()) } catch { return }
  rmSync(pidFile, { force: true })
  if (!Number.isInteger(pid) || pid <= 1) return
  const name = deps.name(pid)
  if (name && SERVERS.includes(basename(name))) deps.kill(pid)
}

type Opts = {
  binary: string
  model: string
  /** parakeet: parakeet-server, which takes the model, the address and the threads, and has no VAD or beam */
  engine?: 'whisper' | 'parakeet'
  /** the VAD model: whisper skips what isn't speech */
  vadModel?: string
  /** how long loading the model may take before giving up (it takes seconds) */
  startTimeoutMs?: number
  threads?: number
  /** where the running program's pid is kept, so a later start can clean up after a crash */
  pidFile?: string
  lookup?: ProcessLookup
  /** the wait before each relaunch in a meeting (tests: none) */
  backoffMs?: number[]
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  /** Explicitly run on the processor (-ng), e.g. for a manual Mac smoke test. */
  cpuOnly?: boolean
}

/** a meeting relaunches a dead or hung server at most this often, waiting longer each time */
export const RELAUNCH_BACKOFF_MS = [1000, 5000, 15_000]
/** this long without trouble since the last relaunch, and the relaunches are all there again */
export const HEALTHY_RESET_MS = 10 * 60_000
export function createWhisperServer(o: Opts) {
  /** the program's name in the log and in errors */
  const name = o.engine === 'parakeet' ? 'parakeet-server' : 'whisper-server'
  let child: ChildProcess | null = null
  let starting: Promise<string> | null = null
  let address: string | null = null
  let launches = 0
  /** the address of the newest launch (known before it has loaded); a request tells which launch it used by this */
  let launchUrl: string | null = null
  const backoff = o.backoffMs ?? RELAUNCH_BACKOFF_MS
  const now = o.now ?? Date.now
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  /** relaunches used in this meeting, and when the last one was */
  let used = 0
  let lastRelaunch = 0
  /** the program went away without being asked to */
  let died = false
  const launch = async (): Promise<string> => {
    if (o.pidFile) { mkdirSync(dirname(o.pidFile), { recursive: true }); killStale(o.pidFile, o.lookup) }
    const port = await freePort()
    // beam 5, as in the model eval
    // 4 threads, never more than the computer has: with more, ggml's spinning threads made whisper 5 to 200 times slower
    const args = ['-m', o.model, '--host', '127.0.0.1', '--port', String(port), '-t', String(o.threads ?? Math.min(4, availableParallelism()))]
    if (o.engine !== 'parakeet') args.push('-bs', '5')
    if (o.vadModel && o.engine !== 'parakeet') args.push('--vad', '-vm', o.vadModel)
    if (o.cpuOnly) args.push('-ng')
    // which model goes in the log too: a report of poor transcripts needs to know if a smaller model was picked (#107)
    console.info('ASR', `${name} starts with ${basename(o.model)} on ${o.cpuOnly ? 'the processor' : 'the graphics card if it can'}`)
    const p = spawn(o.binary, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    launches++
    child = p
    died = false
    if (o.pidFile && p.pid) writeFileSync(o.pidFile, String(p.pid))
    let err = ''
    // which graphics card whisper took goes in the log (on a computer with two, it says if it took the right one)
    let told = false
    p.stderr?.on('data', (d: Buffer) => {
      err = (err + d.toString()).slice(-2000)
      const dev = !told && err.match(/(?:whisper|parakeet)_backend_init_gpu: using (\S+) backend/)?.[1]
      if (dev) { told = true; console.info('ASR', `${name} runs on ${dev}`) }
    })
    const gone = new Promise<never>((_, reject) => {
      p.once('error', (e) => reject(new Error(`${name} could not start: ${e.message}`)))
      p.once('exit', (code, sig) => reject(new Error(`${name} exited (${code ?? sig}) ${err.split('\n').filter(Boolean).slice(-2).join(' | ')}`.trim())))
    })
    gone.catch(() => {})
    p.once('exit', () => {
      if (child === p) { child = null; address = null; died = true }
      if (o.pidFile) { try { if (Number(readFileSync(o.pidFile, 'utf8')) === p.pid) rmSync(o.pidFile, { force: true }) } catch { /* no file */ } }
    })
    const url = `http://127.0.0.1:${port}`
    launchUrl = url
    const healthy = (async () => {
      const deadline = Date.now() + (o.startTimeoutMs ?? 90_000)
      while (Date.now() < deadline) {
        try { if ((await fetch(url + '/', { signal: AbortSignal.timeout(2000) })).ok) return url } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 150))
      }
      throw new Error(`${name} did not start in time`)
    })()
    let up: string
    try { up = await Promise.race([healthy, gone]) } catch (e) {
      healthy.catch(() => {})
      p.kill('SIGKILL')
      throw e
    }
    return up
  }

  const self = {
    get running() { return !!child && !!address },
    /** how many times the program has been started */
    get launches() { return launches },
    /**
     * The address, starting the server if it is not running. A first start is free; starting again after the program
     * died or was killed uses one of the meeting's relaunches (3, each after a longer wait; all back after 10 minutes
     * without trouble). Once they are spent this throws instead of trying again.
     */
    url(): Promise<string> {
      if (address && child) return Promise.resolve(address)
      if (starting) return starting
      let wait = 0
      if (died) {
        if (used && now() - lastRelaunch >= HEALTHY_RESET_MS) used = 0
        if (used >= backoff.length) return Promise.reject(new Error(`${name} stopped and will not be started again this meeting`))
        wait = backoff[used]
        used++
        lastRelaunch = now()
      }
      starting = (wait ? sleep(wait) : Promise.resolve()).then(launch).then((u) => { address = u; return u }).finally(() => { starting = null })
      return starting
    },
    /** a new meeting: all relaunches again */
    resetBudget() { used = 0 },
    /**
     * It hangs or died: kill it and start another (the same relaunch as after a crash). `used` is the address the failed
     * request went to (`at`); if a newer launch exists or is starting, another request already did this, so just wait for that one.
     */
    async wedged(at?: string): Promise<string> {
      if (at === undefined || starting || launchUrl !== at) return self.url()
      const p = child
      if (p) { child = null; address = null; p.kill('SIGKILL') }
      died = true
      return self.url()
    },
    /** does the server at this address (default: the current one) answer? */
    async alive(at?: string): Promise<boolean> {
      const a = at ?? address
      if (!a) return false
      try { return (await fetch(a + '/', { signal: AbortSignal.timeout(2000) })).ok } catch { return false }
    },
    /** hard stop, for quitting (no waiting) */
    kill() { child?.kill('SIGKILL') },
    async stop(): Promise<void> {
      await starting?.catch(() => {})
      const p = child
      child = null; address = null; died = false
      // only our own pid: a newer server may have written its own
      if (o.pidFile && p?.pid) { try { if (Number(readFileSync(o.pidFile, 'utf8')) === p.pid) rmSync(o.pidFile, { force: true }) } catch { /* no file */ } }
      if (!p || p.exitCode !== null || p.signalCode) return
      await new Promise<void>((resolve) => {
        const t = setTimeout(() => p.kill('SIGKILL'), 3000)
        p.once('exit', () => { clearTimeout(t); resolve() })
        p.kill('SIGTERM')
      })
    },
  }
  return self
}
export type WhisperServer = ReturnType<typeof createWhisperServer>

/** Retry a failed request; a timeout can mean inference is wedged even when the health endpoint answers. */
export const recoverer = (srv: WhisperServer, onGaveUp?: () => void) => async (reason: 'gone' | 'timeout', used?: string): Promise<boolean> => {
  try {
    if (reason === 'gone' && used && (await srv.alive(used))) return true
    await srv.wedged(used)
    return true
  } catch (e) {
    console.error('whisper-server could not be brought back', e)
    onGaveUp?.()
    return false
  }
}
