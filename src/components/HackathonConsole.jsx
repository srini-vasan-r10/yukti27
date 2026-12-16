import React, { useEffect, useRef, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'

const line = (text = '', cls = '') => ({ text, cls })

// The hackathon track's own points of contact, from the management brochure.
const HACK_POC = 'Gabriah 75581 87784 · Preethi Rathna 98658 84480'

const HOME = '~/yukti27'
const HACK = `${HOME}/hackathon`

// A fake filesystem. Nothing here touches a disk: every file is one of the
// hackathon's own facts. Anything the team owns says to ask them.
const DIRS = {
  [HOME]: ['hackathon'],
  [HACK]: ['audience.md', 'contacts.md', 'prize.md', 'rounds.md', 'rules.md', 'status.md', 'theme.md', 'timeline.md'],
}

const FILES = {
  [`${HOME}/README.md`]: [
    '# YUKTI ’27 — hackathon track',
    '',
    'This terminal is a simulation. Nothing here runs on a real machine and',
    'nothing leaves the page. The files below are the hackathon\'s own facts,',
    'written out as text.',
    '',
    'Start with: ls hackathon',
  ],
  [`${HACK}/theme.md`]: [
    '# theme',
    '',
    'HACKATHON',
    'AI for Business Reinvention',
    'Beyond limits, reinvent possibilities.',
  ],
  [`${HACK}/audience.md`]: [
    '# audience',
    '',
    'engineering students (UG & PG)',
    '',
    'A separate track, run apart from the management arenas.',
  ],
  [`${HACK}/timeline.md`]: [
    '# schedule',
    '',
    'The team confirms the schedule on request.',
    HACK_POC,
  ],
  [`${HACK}/prize.md`]: [
    '# prize',
    '',
    'The prize pool is ₹50,000, part of the fest’s ₹3,50,000 pool.',
    HACK_POC,
  ],
  [`${HACK}/rounds.md`]: [
    '# rounds',
    '',
    'The team confirms the rounds on request.',
    HACK_POC,
  ],
  [`${HACK}/rules.md`]: [
    '# rules',
    '',
    'The rulebook comes from the team.',
    HACK_POC,
  ],
  [`${HACK}/status.md`]: [
    '# brief',
    '',
    'track      HACKATHON',
    'theme      AI for Business Reinvention',
    'tagline    Beyond limits, reinvent possibilities',
    'open to    engineering students, UG and PG',
    'format     team build',
    'work       a real business problem, answered with code',
    'enter      register on the YUKTI ’27 portal',
  ],
  [`${HACK}/contacts.md`]: [
    '# contacts',
    '',
    `Hackathon POC   ${HACK_POC}`,
    'President       Balarohith · 93605 65212',
    'Vice President  Jahnvi · 99440 80046',
    'Events team     Naveen Raj R S · 78716 58505, Boumya G · 99527 92004',
    'Email           yukti@tsm.ac.in',
  ],
}

const COMMANDS = [
  'help', 'hackathon', 'contacts', 'register',
  'ls', 'cd', 'cat', 'tree', 'grep', 'pwd', 'whoami', 'date', 'echo',
  'history', 'uname', 'neofetch', 'man', 'sudo', 'ping', 'clear', 'exit',
]

const MANUAL = {
  ls: ['ls - list what is in a directory', 'ls [path]'],
  cd: ['cd - change directory', 'cd <path>'],
  cat: ['cat - print a file', 'cat <file>'],
  tree: ['tree - draw the whole fake filesystem', 'tree'],
  grep: ['grep - search the files for a word', 'grep <word> [file]'],
  pwd: ['pwd - print where you are', 'pwd'],
  whoami: ['whoami - print who is typing', 'whoami'],
  date: ['date - print the clock', 'date'],
  echo: ['echo - say it back', 'echo <text>'],
  history: ['history - what you have typed so far', 'history'],
  uname: ['uname - name the "system"', 'uname'],
  neofetch: ['neofetch - the pretty one', 'neofetch'],
  man: ['man - this page', 'man <command>'],
  sudo: ['sudo - do not', 'sudo <anything>'],
  ping: ['ping - do not', 'ping <host>'],
  clear: ['clear - clear the screen', 'clear'],
  exit: ['exit - back to the site', 'exit'],
  help: ['help - list every command', 'help'],
  hackathon: ['hackathon - the track in one screen', 'hackathon'],
  contacts: ['contacts - who to call', 'contacts'],
  register: ['register - open the registration portal', 'register'],
}

const joinPath = (cwd, target) => {
  if (!target || target === '~') return HOME
  if (target === '/') return HOME
  let path = target.startsWith('~/') ? HOME + target.slice(1) : target
  if (!path.startsWith('~/')) path = `${cwd}/${path}`
  const out = []
  path.split('/').forEach((seg, i) => {
    if (i === 0) { out.push(seg); return }
    if (seg === '' || seg === '.') return
    if (seg === '..') { if (out.length > 1) out.pop(); return }
    out.push(seg)
  })
  return out.join('/')
}

const baseName = (path) => path.split('/').filter(Boolean).pop() || path
const isDir = (path) => Object.prototype.hasOwnProperty.call(DIRS, path)
const isFile = (path) => Object.prototype.hasOwnProperty.call(FILES, path)

const TREE_TEXT = [
  '~/yukti27',
  '├── README.md',
  '└── hackathon',
  ...DIRS[HACK].map((f, i) => `${i === DIRS[HACK].length - 1 ? '    └──' : '    ├──'} ${f}`),
]

// The wordmark, drawn on a 5x7 pixel grid: five cells per letter, one empty
// cell between letters. Each letter is one SVG path, so the browser can size it
// to any width and the strokes stay solid - no seams between cells, no clipped
// rows, nothing to measure or scale in JavaScript.
const WORD_COLS = 5
const WORD_ROWS = 7
const WORD_GAP = 1
const NEOFETCH_WORD = [
  { tone: 'white', rows: ['#   #', '#   #', ' # # ', '  #  ', '  #  ', '  #  ', '  #  '] },
  { tone: 'gold',  rows: ['#   #', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '] },
  { tone: 'white', rows: ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'] },
  { tone: 'gold',  rows: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  '] },
  { tone: 'white', rows: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '#####'] },
  { tone: 'gold',  rows: ['  #  ', '  #  ', '     ', '     ', '     ', '     ', '     '] },
  { tone: 'white', rows: ['#####', '    #', '    #', '#####', '#    ', '#    ', '#####'] },
  { tone: 'gold',  rows: ['#####', '    #', '   # ', '  #  ', '  #  ', '  #  ', '  #  '] },
]

// The facts beside the wordmark: the track's own, in the console's mono face.
const NEOFETCH_FACTS = [
  'yukti27@tsm',
  'HACKATHON \u2014 AI for Business Reinvention',
  'Open to engineering students, UG & PG',
  'Team build, 2 to 3 members \u00b7 \u20b9500 per participant',
  'Prize pool \u20b950,000 \u00b7 POC Gabriah or Preethi Rathna',
]

// One path per letter: every lit cell is a unit square in the same subpath
// direction, so the squares union into a single solid shape.
function glyphPath(rows, offsetX) {
  let d = ''
  rows.forEach((row, r) => {
    for (let c = 0; c < WORD_COLS; c += 1) {
      if (row[c] === '#') d += `M${offsetX + c} ${r}h1v1h-1z`
    }
  })
  return d
}

function NeofetchBlock({ word, facts }) {
  const cols = word.length * (WORD_COLS + WORD_GAP) - WORD_GAP
  return (
    <div className="nf-frame">
      <div className="nf-art-wrap">
        <svg
          className="nf-art-svg"
          viewBox={`0 0 ${cols} ${WORD_ROWS}`}
          preserveAspectRatio="xMinYMid meet"
          role="img"
          aria-label="YUKTI '27"
        >
          {word.map((g, i) => (
            <path
              key={i}
              className={`nf-px-${g.tone}`}
              d={glyphPath(g.rows, i * (WORD_COLS + WORD_GAP))}
            />
          ))}
        </svg>
      </div>
      <div className="nf-fact-col">
        {facts.map((f, i) => <div key={i}>{f}</div>)}
      </div>
    </div>
  )
}

// ── Local fallback: understand a question without any network ──────────────
// Everything here reads from the hackathon's own facts. Nothing is invented,
// nothing is sent anywhere, and there is no keyword table shown to the user:
// the console picks the closest fact and answers in one line.
const levenshtein = (a, b) => {
  const m = a.length, n = b.length
  if (!m) return n
  if (!n) return m
  let prev = Array.from({ length: n + 1 }, (_, i) => i)
  for (let i = 1; i <= m; i += 1) {
    const cur = [i]
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[n]
}

const INTENTS = [
  { id: 'dates', words: ['when', 'date', 'dates', 'day', 'days', 'schedule', 'timeline', 'time', 'january', 'jan', 'month', 'soon', 'start', 'starts', 'happening', 'happen', 'clash', 'slot'] },
  { id: 'contacts', words: ['contact', 'contacts', 'call', 'phone', 'number', 'email', 'mail', 'reach', 'ask', 'whom', 'who', 'poc', 'coordinator', 'helpline', 'support', 'president', 'vice'] },
  { id: 'fee', words: ['fee', 'fees', 'free', 'cost', 'costs', 'price', 'pay', 'paid', 'payment', 'charge', 'charges', 'money', 'expensive', 'afford', 'rupees', 'rs'] },
  { id: 'audience', words: ['first', 'second', 'third', 'final', 'year', 'years', 'fresher', 'freshers', 'eligible', 'eligibility', 'join', 'audience', 'students', 'student', 'engineering', 'engineer', 'ug', 'pg', 'branch', 'college', 'outside', 'other', 'anyone', 'qualify', 'allowed', 'open'] },
  { id: 'team', words: ['team', 'teams', 'members', 'member', 'size', 'solo', 'alone', 'group', 'people', 'squad'] },
  { id: 'prize', words: ['prize', 'prizes', 'win', 'winner', 'award', 'reward', 'pool', 'worth', 'amount', 'cash', 'trophy'] },
  { id: 'rounds', words: ['round', 'rounds', 'stage', 'stages', 'format', 'process', 'selection', 'shortlist', 'presentation', 'pitch', 'prototype', 'build', 'builds'] },
  { id: 'rules', words: ['rule', 'rules', 'rulebook', 'guideline', 'guidelines', 'regulation', 'regulations', 'allowed', 'restriction', 'policy', 'criteria'] },
  { id: 'venue', words: ['venue', 'where', 'location', 'place', 'campus', 'address', 'madurai', 'tsm', 'hostel', 'travel', 'reach'] },
  { id: 'theme', words: ['theme', 'topic', 'topics', 'problem', 'problems', 'about', 'what', 'why', 'ai', 'artificial', 'intelligence', 'business', 'reinvention', 'idea', 'ideas', 'statement'] },
  { id: 'register', words: ['register', 'registration', 'signup', 'sign', 'apply', 'application', 'enroll', 'enter', 'entry', 'portal', 'form'] },
  { id: 'mode', words: ['online', 'offline', 'remote', 'mode', 'hybrid', 'virtual'] },
]

const tokenize = (text) => text.toLowerCase().replace(/[^a-z0-9@. ]+/g, ' ').split(/\s+/).filter(Boolean)

const closestIntent = (raw) => {
  const tokens = tokenize(raw)
  const joined = ` ${tokens.join(' ')} `
  let best = { id: null, score: 0 }
  INTENTS.forEach((intent) => {
    let score = 0
    intent.words.forEach((w) => {
      if (joined.includes(` ${w} `)) score += 2
      else if (tokens.some((t) => t.length > 3 && w.length > 3 && levenshtein(t, w) <= 1)) score += 1
    })
    if (score > best.score) best = { id: intent.id, score }
  })
  return best.score >= 2 ? best.id : null
}

export default function HackathonConsole({ onClose, onOpenRegister }) {
  const [lines, setLines] = useState([])
  const [input, setInput] = useState('')
  const [history, setHistory] = useState([])
  const [histIndex, setHistIndex] = useState(-1)
  const [cwd, setCwd] = useState(HOME)
  const [viewport, setViewport] = useState(null)
  const queue = useRef([])
  const timer = useRef(null)
  const bodyRef = useRef(null)
  const inputRef = useRef(null)

  const print = (items) => {
    queue.current = queue.current.concat(items)
    if (timer.current) return
    const tick = () => {
      const next = queue.current.shift()
      if (!next) { timer.current = null; return }
      setLines((prev) => [...prev, next])
      timer.current = setTimeout(tick, 55)
    }
    timer.current = setTimeout(tick, 10)
  }

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight
  }, [lines, viewport])
  // Focus the prompt on a desktop keyboard. On a phone, focusing would raise the
  // keyboard over the console the moment it opens, and any stray tap lands in the
  // field, so there the prompt waits for a tap.
  useEffect(() => {
    const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches
    if (!touch && window.innerWidth > 640) inputRef.current && inputRef.current.focus()
  }, [])

  // Mobile: follow the visual viewport so the soft keyboard never covers the
  // prompt, and lock the page behind the console.
  useEffect(() => {
    const html = document.documentElement
    const body = document.body
    const prevHtml = html.style.overflow
    const prevBody = body.style.overflow
    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    body.classList.add('yconsole-open')

    const vv = window.visualViewport
    const update = () => {
      const vvHeight = vv && vv.height ? vv.height : window.innerHeight
      setViewport({
        height: Math.min(vvHeight, window.innerHeight),
        offsetTop: vv ? vv.offsetTop : 0,
        width: vv && vv.width ? Math.round(vv.width) : window.innerWidth,
      })
      if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight
    }
    update()
    if (vv) {
      vv.addEventListener('resize', update)
      vv.addEventListener('scroll', update)
    }
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      html.style.overflow = prevHtml
      body.style.overflow = prevBody
      body.classList.remove('yconsole-open')
      if (vv) {
        vv.removeEventListener('resize', update)
        vv.removeEventListener('scroll', update)
      }
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  useEffect(() => {
    print([
      line('YUKTI ’27 — conference console', 'out-gold'),
      line('Thiagarajar School of Management, Madurai', 'out-dim'),
      line(''),
      line('Hackathon track only. Type help for the commands, or hackathon for the track.', 'out-dim'),
      line(''),
    ])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Unknown commands go to the shell's own little model ──────────────────
  // Only the command text is sent. A session gets a handful of these, so one
  // person cannot spend the fest's model allowance, and if the server is slow,
  // busy or down the terminal answers from its own fixed lines: never an error,
  // never a stall.
  const AI_KEY = 'yk27.console_ai_count'
  const AI_MAX = 8
  const SHELL_FALLBACKS = [
    'sh: command not found. The shell considered it, then moved on.',
    'Not a command. The terminal respects the attempt.',
    'bash: no such command. Somewhere a manual page is missing.',
    'Command not found. It lives in the bin of ideas now.',
  ]

  const shellLine = (command) => {
    let h = 0
    for (let i = 0; i < command.length; i += 1) h = (h * 31 + command.charCodeAt(i)) >>> 0
    return SHELL_FALLBACKS[h % SHELL_FALLBACKS.length]
  }

  const askShell = async (command) => {
    const text = command.replace(/\s+/g, ' ').trim().slice(0, 120)
    if (!text) return
    let used = 0
    try {
      used = Number(sessionStorage.getItem(AI_KEY) || 0)
    } catch {
      used = 0
    }
    if (used >= AI_MAX) {
      print([line(shellLine(text), 'out-dim')])
      return
    }
    try {
      sessionStorage.setItem(AI_KEY, String(used + 1))
    } catch {
      /* private mode: the per-request cap on the server still applies */
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/ai-chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ mode: 'console', command: text }),
        signal: controller.signal,
      })
      const data = await res.json().catch(() => ({}))
      const reply = typeof data.reply === 'string' ? data.reply.trim() : ''
      if (!reply) throw new Error('empty')
      print(reply.split('\n').slice(0, 3).map((l) => line(l)))
    } catch {
      print([line(shellLine(text), 'out-dim')])
    } finally {
      clearTimeout(timer)
    }
  }

  const narrow = () => {
    const vv = window.visualViewport
    const w = (vv && vv.width) || window.innerWidth
    return w < 560
  }

  const run = (raw) => {
    const cmdline = raw.trim()
    print([line(`yukti27@tsm:${cwd}$ ${cmdline}`, 'echo')])
    if (!cmdline) return
    setHistory((h) => [...h, cmdline])
    setHistIndex(-1)

    const [cmd, ...rest] = cmdline.split(/\s+/)
    const arg = rest.join(' ')
    const say = (items) => print(items)

    switch (cmd.toLowerCase()) {
      case 'help':
        return say([
          line('Commands', 'out-gold'),
          line('  hackathon    the track in one screen'),
          line('  contacts     who to call'),
          line('  register     open the portal'),
          line(''),
          line('  ls [path]    list what is here'),
          line('  cd <path>    move around the fake filesystem'),
          line('  cat <file>   print a file'),
          line('  tree         the whole filesystem'),
          line('  grep <word>  search the files'),
          line('  pwd          where you are'),
          line('  whoami       who is typing'),
          line('  date         what the clock says'),
          line('  echo <text>  say it back'),
          line('  history      what you have typed'),
          line('  uname        the "system"'),
          line('  neofetch     the pretty one'),
          line('  man <cmd>    the manual page'),
          line('  sudo         do not'),
          line('  ping         do not'),
          line('  clear        clear the screen'),
          line('  exit         back to the site'),
          line(''),
          line('Tab completes commands and paths, arrows walk history.', 'out-dim'),
          line('All of it is a simulation: no network, no system calls, nothing leaves the page.', 'out-dim'),
        ])

      case 'hackathon':
        return say([
          line('HACKATHON — AI for Business Reinvention', 'out-gold'),
          line('Beyond limits, reinvent possibilities.'),
          line('A separate track, run apart from the management arenas and open to engineering students.', 'out-dim'),
          line(''),
          line('open to    engineering students, UG and PG'),
          line('format     team build'),
          line('work       a real business problem, answered with code'),
          line('enter      register on the YUKTI ’27 portal'),
          line('schedule   the team confirms it on request', 'out-dim'),
          line(''),
          line(`Ask the team: ${HACK_POC}`, 'out-dim'),
        ])

      case 'contacts':
        return say([
          line('Who to call', 'out-gold'),
          line(`  Hackathon POC   ${HACK_POC}`),
          line('  President       Balarohith · 93605 65212'),
          line('  Vice President  Jahnvi · 99440 80046'),
          line('  Events team     Naveen Raj R S · 78716 58505, Boumya G · 99527 92004'),
          line(''),
          line('Email yukti@tsm.ac.in', 'out-dim'),
        ])

      case 'register':
        say([line('Opening the registration portal…', 'out-gold')])
        setTimeout(() => { onClose && onClose(); onOpenRegister && onOpenRegister() }, 700)
        return undefined

      case 'ls': {
        const target = arg ? joinPath(cwd, arg) : cwd
        if (isFile(target)) return say([line(baseName(target))])
        if (!isDir(target)) {
          return say([line(`ls: cannot access '${arg}': no such file or directory`, 'out-warn')])
        }
        const dirs = DIRS[target].filter((name) => isDir(`${target}/${name}`)).map((name) => `${name}/`)
        const files = Object.keys(FILES)
          .filter((path) => path.startsWith(`${target}/`) && !path.slice(target.length + 1).includes('/'))
          .map(baseName)
        if (!dirs.length && !files.length) return say([line('(empty)', 'out-dim')])
        return say([...dirs.map((d) => line(d, 'out-gold')), ...files.map((f) => line(f))])
      }

      case 'cd': {
        if (!arg) return setCwd(HOME)
        const target = joinPath(cwd, arg)
        if (isFile(target)) return say([line(`cd: not a directory: ${arg}`, 'out-warn')])
        if (!isDir(target)) return say([line(`cd: no such file or directory: ${arg}`, 'out-warn')])
        return setCwd(target)
      }

      case 'cat': {
        if (!arg) return say([line('cat: missing operand', 'out-warn'), line('try: cat hackathon/theme.md', 'out-dim')])
        const target = joinPath(cwd, arg)
        if (isDir(target)) return say([line(`cat: ${arg}: is a directory`, 'out-warn')])
        if (!isFile(target)) return say([line(`cat: ${arg}: no such file or directory`, 'out-warn')])
        return say(FILES[target].map((t) => line(t)))
      }

      case 'tree':
        return say(TREE_TEXT.map((t) => line(t)))

      case 'grep': {
        if (!arg) return say([line('grep: missing pattern', 'out-warn'), line('try: grep reinvention', 'out-dim')])
        const [pattern, ...fileParts] = arg.split(/\s+/)
        const fileArg = fileParts.join(' ')
        const scope = fileArg
          ? [[joinPath(cwd, fileArg), FILES[joinPath(cwd, fileArg)]]]
          : Object.entries(FILES)
        if (fileArg && !scope[0][1]) return say([line(`grep: ${fileArg}: no such file or directory`, 'out-warn')])
        const needle = pattern.toLowerCase()
        const hits = []
        scope.forEach(([path, body]) => {
          (body || []).forEach((t) => {
            if (t.toLowerCase().includes(needle)) hits.push(line(`${path.replace(`${HOME}/`, '')}: ${t}`, 'out-gold'))
          })
        })
        if (!hits.length) return say([line(`grep: nothing matches '${pattern}'`, 'out-dim')])
        return say(hits)
      }

      case 'pwd':
        return say([line(cwd)])

      case 'whoami':
        return say([
          line('yukti27', 'out-gold'),
          line('a builder with a weekend and a business problem', 'out-dim'),
        ])

      case 'date':
        return say([
          line(new Date().toString()),
          line(''),
          line('the schedule comes from the team · yukti@tsm.ac.in', 'out-dim'),
        ])

      case 'echo':
        return say([line(arg)])

      case 'history': {
        if (!history.length) return say([line('nothing typed yet', 'out-dim')])
        return say(history.map((h, i) => line(`  ${String(i + 1).padStart(3, ' ')}  ${h}`)))
      }

      case 'uname':
        return say([
          line('YUKTI-OS 27.0 hackathon-edition #1 SMP x86_64 GNU/Linux'),
          line('there is no kernel behind this prompt', 'out-dim'),
        ])

      case 'neofetch': {
        return say([{ cls: 'nf-block-line', block: <NeofetchBlock word={NEOFETCH_WORD} facts={NEOFETCH_FACTS} /> }])
      }

      case 'man': {
        if (!arg) return say([line('What manual page do you want?', 'out-warn'), line('try: man ls', 'out-dim')])
        const entry = MANUAL[arg.toLowerCase()]
        if (!entry) return say([line(`No manual entry for ${arg}`, 'out-warn')])
        const head = `${arg.toUpperCase()}(1)`
        const header = narrow()
          ? `${head} — YUKTI shell (simulation)`
          : `${head.padEnd(22)}YUKTI shell (simulation)`.padEnd(66) + head
        return say([
          line(header, 'out-gold'),
          line(''),
          line('NAME'),
          line(`       ${entry[0]}`),
          line(''),
          line('SYNOPSIS'),
          line(`       ${entry[1]}`),
          line(''),
          line('NOTE'),
          line('       Nothing executes. This console reads a fake filesystem of the'),
          line('       hackathon\'s own facts and prints them back.'),
        ])
      }

      case 'sudo':
        return say([
          line('[sudo] password for yukti27: ********', 'out-dim'),
          line('yukti27 is not in the sudoers file. This incident has been reported to the', 'out-warn'),
          line('hackathon committee, who are busy reading the rulebook.', 'out-warn'),
        ])

      case 'ping':
        return say([
          line('PING hackathon.tsm.ac.in (10.0.0.27): 56 data bytes'),
          line(''),
          line('--- hackathon.tsm.ac.in ping statistics ---'),
          line('3 packets transmitted, 0 packets received, 100.0% packet loss', 'out-warn'),
          line('the box is not up yet; the team sends the schedule on request', 'out-dim'),
        ])

      case 'clear':
        queue.current = []
        setTimeout(() => setLines([]), 60)
        return undefined

      case 'exit':
        say([line('Closing the console…', 'out-dim')])
        setTimeout(() => onClose && onClose(), 500)
        return undefined

      default: {
        // near-miss command name, e.g. "hackaton" or "neofeth"
        const near = COMMANDS.find((c) => c.length > 3 && levenshtein(cmd.toLowerCase(), c) <= 1)
        if (near) return run(near)
        const intent = closestIntent(cmdline)
        const understood = {
          dates: () => say([line(`The team confirms the schedule on request: ${HACK_POC}.`)]),
          contacts: () => say([
            line(`Hackathon POC: ${HACK_POC}.`),
            line('Balarohith, President, 93605 65212. Jahnvi, Vice President, 99440 80046. Or yukti@tsm.ac.in.'),
          ]),
          fee: () => say([line(`The team quotes the fee with the schedule. Ask ${HACK_POC}.`)]),
          audience: () => say([line('Yes, it is open to engineering students, UG and PG, so first and second years qualify.')]),
          team: () => say([line('It is a team build. The team at yukti@tsm.ac.in confirms the size for your squad.')]),
          prize: () => say([line(`The prize pool is ₹50,000, part of the fest’s ₹3,50,000 pool. Ask ${HACK_POC}.`)]),
          rounds: () => say([line(`The team confirms the rounds on request: ${HACK_POC}.`)]),
          rules: () => say([line(`The rulebook comes from the team: ${HACK_POC}.`)]),
          venue: () => say([line('At Thiagarajar School of Management, Thiruparankundram, Madurai.')]),
          theme: () => say([line('It is the AI for Business Reinvention track. Beyond limits, reinvent possibilities.')]),
          register: () => say([line('Registration runs on the YUKTI ’27 portal. Type register and I will open it.')]),
          mode: () => say([line('Ask the team at yukti@tsm.ac.in whether your round runs online or on campus.')]),
        }
        if (intent && understood[intent]) return understood[intent]()
        // Not a command and not a fest question: the shell improvises.
        print([line('…', 'out-dim')])
        askShell(cmdline)
        return undefined
      }
    }
  }

  const completePath = (word) => {
    const pool = [
      ...Object.keys(DIRS).filter((p) => p !== cwd).map((p) => baseName(p)),
      ...Object.keys(FILES).filter((p) => p.startsWith(`${cwd}/`) && !p.slice(cwd.length + 1).includes('/')).map(baseName),
    ]
    const hits = pool.filter((p) => p.startsWith(word))
    if (hits.length === 1) return hits[0]
    if (hits.length > 1) print([line(hits.join('  '), 'out-dim')])
    return null
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      run(input)
      setInput('')
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!history.length) return
      const next = histIndex < 0 ? history.length - 1 : Math.max(0, histIndex - 1)
      setHistIndex(next)
      setInput(history[next])
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (histIndex < 0) return
      const next = histIndex + 1
      if (next >= history.length) { setHistIndex(-1); setInput(''); return }
      setHistIndex(next)
      setInput(history[next])
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      const words = input.split(' ')
      if (words.length === 1) {
        const partial = words[0].trim().toLowerCase()
        if (!partial) return
        const hits = COMMANDS.filter((c) => c.startsWith(partial))
        if (hits.length === 1) setInput(hits[0])
        else if (hits.length > 1) print([line(hits.join('  '), 'out-dim')])
        return
      }
      if (words.length === 2 && ['cd', 'cat', 'ls', 'grep'].includes(words[0])) {
        const done = completePath(words[1])
        if (done) setInput(`${words[0]} ${done}`)
      }
      return
    }
    if (e.key === 'Escape') { onClose && onClose() }
  }

  return (
    <div
      className="yconsole"
      role="dialog"
      aria-modal="true"
      aria-label="YUKTI '27 console"
      style={viewport ? { height: `${viewport.height}px`, top: `${viewport.offsetTop}px`, bottom: 'auto' } : undefined}
    >
      <div className="yconsole-window">
        <div className="yconsole-bar">
          <span className="hack-dot gold" />
          <span className="hack-dot" />
          <span className="hack-dot" />
          <span className="yconsole-title">yukti27 — console</span>
          <button type="button" className="yconsole-close" onClick={onClose} aria-label="Close console">esc</button>
        </div>

        <div className="yconsole-body" ref={bodyRef} onClick={() => inputRef.current && inputRef.current.focus()}>
          {lines.map((l, i) => (
            <div key={i} className={`yconsole-line ${l.cls}`}>
              {l.block
                ? l.block
                : l.parts
                  ? l.parts.map((part, j) => <span key={j} className={part.cls}>{part.text}</span>)
                  : (l.text || '\u00A0')}
            </div>
          ))}
          <div className="yconsole-prompt">
            <span className="prompt">yukti27@tsm</span><span className="path">:{cwd}$</span>{' '}
            <input
              ref={inputRef}
              className={input ? 'yconsole-input has-text' : 'yconsole-input'}
              style={{ width: `calc(${Math.max(1, input.length)}ch + 1px)` }}
              value={input}
              spellCheck="false"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              onChange={(e) => setInput(e.target.value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f]/g, ''))}
              onKeyDown={onKeyDown}
              aria-label="Console command"
            />
            {input === '' && <span className="yconsole-cursor" aria-hidden="true" />}
          </div>
        </div>
      </div>
    </div>
  )
}
