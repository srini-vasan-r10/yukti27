import React, { useEffect, useRef, useState } from 'react'

const line = (text = '', cls = '') => ({ text, cls })

const HOME = '~/yukti27'
const HACK = `${HOME}/hackathon`

// A fake filesystem. Nothing here touches a disk: every file is one of the
// hackathon's own printed facts, or an honest "awaited from the committee".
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
    '# timeline',
    '',
    'dates      to be announced by the committee',
    'status     schedule awaited · registration opens with it',
    '',
    'Nothing is scheduled here that the committee has not printed.',
  ],
  [`${HACK}/prize.md`]: [
    '# prize',
    '',
    'prize      to be announced by the committee',
    '',
    'No figure goes up until it is printed and signed off.',
  ],
  [`${HACK}/rounds.md`]: [
    '# rounds',
    '',
    'rounds     to be announced by the committee',
    '',
    'The round structure is being set by the committee.',
  ],
  [`${HACK}/rules.md`]: [
    '# rules',
    '',
    'rules      to be announced by the committee',
    '',
    'Rules are published with the schedule, before registration opens.',
  ],
  [`${HACK}/status.md`]: [
    '# status',
    '',
    'schedule awaited',
    'registration opens with the schedule',
    'enquiries  yukti@tsm.ac.in',
  ],
  [`${HACK}/contacts.md`]: [
    '# contacts',
    '',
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

const NEOFETCH_ART = [
  '   Y   Y U   U K   K TTTTT III',
  '    Y Y  U   U K  K    T    I ',
  '     Y   U   U KKK     T    I ',
  '     Y   U   U K  K    T    I ',
  '     Y    UUU  K   K   T   III',
]

const NEOFETCH_FACTS = [
  'yukti27@tsm',
  '-----------',
  'OS        YUKTI OS 27.0 (simulation)',
  'Host      Thiagarajar School of Management, Madurai',
  'Track     HACKATHON — AI for Business Reinvention',
  'Audience  engineering students (UG & PG)',
  'Dates     to be announced by the committee',
  'Prize     to be announced by the committee',
  'Shell     ysh 0.27 (pretend)',
]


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
  useEffect(() => { inputRef.current && inputRef.current.focus() }, [])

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
      line('Hackathon track only. A simulation: nothing here executes.', 'out-dim'),
      line('Type help for the commands, or hackathon for the track.', 'out-dim'),
      line(''),
    ])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
          line('audience   engineering students (UG & PG)'),
          line('dates      to be announced by the committee'),
          line('prize      to be announced by the committee'),
          line('rounds     to be announced by the committee'),
          line('rules      to be announced by the committee'),
          line('status     schedule awaited · registration opens with it', 'out-dim'),
          line(''),
          line('Ask the team: yukti@tsm.ac.in', 'out-dim'),
        ])

      case 'contacts':
        return say([
          line('Who to call', 'out-gold'),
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
          line('the hackathon\'s own dates: to be announced by the committee', 'out-dim'),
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
        // Side by side only when the screen is wide enough for both columns;
        // on a phone the art and the facts stack so nothing runs off the edge.
        const wide = !narrow()
        if (!wide) {
          return say([
            ...NEOFETCH_ART.map((t, i) => line(t.trimEnd(), i === 0 ? 'out-gold' : '')),
            line(''),
            ...NEOFETCH_FACTS.map((t, i) => line(t, i === 0 ? 'out-gold' : (t.startsWith('---') ? 'out-gold' : ''))),
          ])
        }
        const rows = Math.max(NEOFETCH_ART.length, NEOFETCH_FACTS.length)
        const out = []
        for (let i = 0; i < rows; i += 1) {
          const art = (NEOFETCH_ART[i] || '').padEnd(31, ' ')
          const fact = NEOFETCH_FACTS[i] || ''
          out.push(line(`${art}${fact}`, i < 2 ? 'out-gold' : ''))
        }
        return say(out)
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
          line('hackathon committee, who are still deciding the rounds.', 'out-warn'),
        ])

      case 'ping':
        return say([
          line('PING hackathon.tsm.ac.in (10.0.0.27): 56 data bytes'),
          line(''),
          line('--- hackathon.tsm.ac.in ping statistics ---'),
          line('3 packets transmitted, 0 packets received, 100.0% packet loss', 'out-warn'),
          line('the box is not up yet; the committee has not published the schedule', 'out-dim'),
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
          dates: () => say([line('No dates yet. The committee has not published the hackathon schedule, and registration opens with it.')]),
          contacts: () => say([line('Balarohith, President, 93605 65212. Jahnvi, Vice President, 99440 80046. Or yukti@tsm.ac.in.')]),
          fee: () => say([line('No fee is printed for the hackathon yet, so I will not quote one. It comes with the schedule; yukti@tsm.ac.in can confirm.')]),
          audience: () => say([line('Yes, it is open to engineering students, UG and PG, so first and second years qualify.')]),
          team: () => say([line('Team size is not printed yet. The committee publishes it with the schedule.')]),
          prize: () => say([line('Prize is not announced. It goes up with the schedule, and I will not guess it.')]),
          rounds: () => say([line('Rounds are not printed yet. The structure comes with the schedule.')]),
          rules: () => say([line('Rules are published with the schedule, before registration opens.')]),
          venue: () => say([line('At Thiagarajar School of Management, Thiruparankundram, Madurai.')]),
          theme: () => say([line('It is the AI for Business Reinvention track. Beyond limits, reinvent possibilities.')]),
          register: () => say([line('Registration opens with the schedule. Type register and I will open the portal.')]),
          mode: () => say([line('Online or on campus is not printed yet. It comes with the schedule.')]),
        }
        if (intent && understood[intent]) return understood[intent]()
        return say([
          line('I do not know that one. Type help to see what I can answer.', 'out-dim'),
        ])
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
            <div key={i} className={`yconsole-line ${l.cls}`}>{l.text || '\u00A0'}</div>
          ))}
          <div className="yconsole-prompt">
            <span className="prompt">yukti27@tsm</span><span className="path">:{cwd}$</span>{' '}
            <input
              ref={inputRef}
              className="yconsole-input"
              style={{ width: `${Math.max(1, input.length)}ch` }}
              value={input}
              spellCheck="false"
              autoComplete="off"
              onChange={(e) => setInput(e.target.value)}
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
