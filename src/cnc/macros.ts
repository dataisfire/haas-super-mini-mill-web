import type { NCProgram } from './programs'

export class ProgramError extends Error {
  constructor(
    public line: number,
    message: string,
    public file?: string,
  ) {
    super(file ? file + ' · ' + message : message)
  }
}

export type Registers = Record<number, number>
export type MacroWrite = { id: number; value: number | undefined }
type Context = {
  blockDelete: boolean
  library?: readonly NCProgram[]
  variables?: Registers
  modal: { metric: boolean }
  settings?: { 9: string }
}
type Instruction = {
  code: string
  line: number
  file?: string
  barrier: boolean
  write?: MacroWrite
  frame?: Registers
}
type Fail = (msg: string) => never

// Only user variables belong to this interpreter. Never map system parameters
// onto browser objects, or execute program text as JavaScript.
export function register(n: number) {
  if (!Number.isInteger(n)) return -1
  if ((n >= 0 && n <= 33) || (n >= 10000 && n <= 10999)) return n
  if ((n >= 100 && n <= 199) || (n >= 500 && n <= 699) || (n >= 800 && n <= 999)) return n + 10000
  return -1
}
const deg = Math.PI / 180
const functions: Record<string, (n: number) => number> = {
  SIN: (n) => Math.sin(n * deg),
  COS: (n) => Math.cos(n * deg),
  TAN: (n) => Math.tan(n * deg),
  ASIN: (n) => Math.asin(n) / deg,
  ACOS: (n) => Math.acos(n) / deg,
  ATAN: (n) => Math.atan(n) / deg,
  SQRT: Math.sqrt,
  ABS: Math.abs,
  ROUND: (n) => Math.sign(n) * Math.round(Math.abs(n)),
  FIX: Math.trunc,
  FUP: (n) => Math.sign(n) * Math.ceil(Math.abs(n)),
  LN: Math.log,
  EXP: Math.exp,
}
const priority: Record<string, number> = {
  OR: 1,
  XOR: 1,
  AND: 2,
  EQ: 3,
  NE: 3,
  GT: 3,
  GE: 3,
  LT: 3,
  LE: 3,
  '+': 4,
  '-': 4,
  '*': 5,
  '/': 5,
  MOD: 5,
}
function operate(op: string, l: number, r: number) {
  // A vacant variable is distinct from zero for EQ and NE.
  if (op === 'EQ' || op === 'NE')
    return Number((op === 'EQ') === (l === r || (Number.isNaN(l) && Number.isNaN(r))))
  const a = Number.isNaN(l) ? 0 : l,
    b = Number.isNaN(r) ? 0 : r
  switch (op) {
    case '+':
      return a + b
    case '-':
      return a - b
    case '*':
      return a * b
    case '/':
      return a / b
    case 'MOD':
      return a % b
    case 'GT':
      return Number(a > b)
    case 'GE':
      return Number(a >= b)
    case 'LT':
      return Number(a < b)
    case 'LE':
      return Number(a <= b)
    case 'AND':
      return a & b
    case 'OR':
      return a | b
    case 'XOR':
      return a ^ b
    default:
      return NaN
  }
}
class Reader {
  i = 0
  constructor(
    public s: string,
    private locals: Registers,
    private globals: Registers,
    private fail: Fail,
  ) {}
  token(re: RegExp) {
    re.lastIndex = this.i
    const hit = re.exec(this.s)
    if (hit) this.i = re.lastIndex
    return hit?.[0]
  }
  require(ch: string) {
    if (this.s[this.i++] !== ch) this.fail('Expected ' + ch + ' in macro expression.')
  }
  check(v: number) {
    if (!Number.isFinite(v) || Math.abs(v) > 1e10) this.fail('Macro arithmetic outside range.')
    return v
  }
  key(depth: number) {
    this.require('#')
    const id = register(this.s[this.i] === '[' ? this.atom(depth + 1) : Number(this.token(/\d+/y)))
    if (id < 0) this.fail('Unsupported macro register. Use #1–33 or user globals.')
    return id
  }
  atom(depth = 0): number {
    if (depth > 24) this.fail('Macro expression nesting limit.')
    const ch = this.s[this.i]
    if (ch === '#') {
      const id = this.key(depth)
      return (id < 100 ? this.locals : this.globals)[id] ?? NaN
    }
    if (ch === '[') {
      this.i++
      const v = this.expression(depth + 1)
      this.require(']')
      return v
    }
    if (ch === '-' || ch === '+') {
      this.i++
      return (ch === '-' ? -1 : 1) * this.atom(depth + 1)
    }
    const name = this.token(/[A-Z]+/y)
    if (name) {
      if (!Object.hasOwn(functions, name) || this.s[this.i] !== '[')
        this.fail('Unsupported macro function ' + name)
      const v = this.atom(depth + 1)
      if (name === 'ATAN' && this.s.startsWith('/[', this.i)) {
        this.i++
        return this.check(Math.atan2(v, this.atom(depth + 1)) / deg)
      }
      return this.check(functions[name](v))
    }
    return this.check(Number(this.token(/(?:\d+\.?\d*|\.\d+)/y)))
  }
  expression(depth = 0, min = 1): number {
    let a = this.atom(depth)
    while (this.i < this.s.length) {
      const at = this.i,
        op = this.token(/(?:[+\-*/]|MOD|AND|XOR|OR|EQ|NE|LT|LE|GT|GE)/y)
      if (!op || priority[op] < min) {
        this.i = at
        break
      }
      a = this.check(operate(op, a, this.expression(depth + 1, priority[op] + 1)))
    }
    return a
  }
  exact() {
    const v = this.expression()
    if (this.i !== this.s.length) this.fail('Unexpected macro text near ' + this.s.slice(this.i, this.i + 15))
    return v
  }
  // Keep decimal points so Setting 162 cannot rescale a computed coordinate.
  addresses() {
    let code = ''
    while (this.i < this.s.length) {
      const c = this.s[this.i]
      if (c === '#' || c === '[') {
        const sign = code.endsWith('-') ? -1 : 1
        if (/[+-]$/.test(code)) code = code.slice(0, -1)
        if (!/[A-Z]$/.test(code)) this.fail('Use one expression per address.')
        const v = sign * this.atom()
        if (Number.isNaN(v)) this.fail('Unassigned macro variable in address.')
        if (this.i < this.s.length && !/[A-Z]/.test(this.s[this.i]))
          this.fail('Unexpected text after a computed address.')
        code += v.toFixed(9).replace(/0+$/, '')
      } else {
        code += c
        this.i++
      }
    }
    return code
  }
}

function unit(text: string, deleteBlocks: boolean, file?: string) {
  const labels = new Map<number, number>(),
    jumps = new Map<number, number>()
  const stack: { id: string; line: number }[] = []
  const rows = text.split(/\r\n?|\n/).map((raw, line) => {
    const clean = raw.replace(/\([^()]*\)/g, ' ').split(';')[0]
    if (/[()]/.test(clean)) throw new ProgramError(line, 'Unclosed or nested comment.', file)
    let code = clean
      .toUpperCase()
      .replace(/([\d.])\s+(?=[\d.])/g, '$1!')
      .replace(/\s/g, '')
    const barrier = code.startsWith('/')
    if (barrier) code = deleteBlocks ? '' : code.slice(1)
    const n = code.match(/^N(\d+)(?![\d.])/)
    if (n) {
      const id = Number(n[1])
      labels.set(id, labels.has(id) ? -1 : line)
      code = code.slice(n[0].length)
    }
    const begin = code.match(/^WHILE\[.*\]DO([123])$/),
      end = code.match(/^END([123])$/)
    if (begin) {
      if (stack.some((e) => e.id === begin[1]))
        throw new ProgramError(line, 'Duplicate active DO number.', file)
      stack.push({ id: begin[1], line })
    }
    if (end) {
      const top = stack.pop()
      if (!top || top.id !== end[1]) throw new ProgramError(line, 'Unmatched END.', file)
      jumps.set(top.line, line)
      jumps.set(line, top.line)
    }
    return { code, barrier }
  })
  if (stack.length) throw new ProgramError(stack[0].line, 'WHILE needs matching END.', file)
  return { rows, labels, jumps, file }
}
const letters = 'ABCIJKDEF H M   QRSTUVWXYZ'
function callWords(code: string, macro: boolean, metric: boolean, fail: Fail) {
  const args: Registers = {}
  const pattern = /([A-Z])([+-]?(?:\d+\.?\d*|\.\d+))/y
  let target: number | undefined,
    repeat: number | undefined,
    ijk = 0
  for (let i = 0; i < code.length;) {
    pattern.lastIndex = i
    const word = pattern.exec(code)
    if (!word) return fail('Use a separate subprogram call with P and optional L.')
    const [, letter, raw] = word
    const value = Number(raw)
    i = pattern.lastIndex
    if (letter === 'P' && target === undefined) target = value
    else if (letter === 'L' && repeat === undefined) repeat = value
    else if (macro && letters.includes(letter)) {
      let id = letters.indexOf(letter) + 1
      if ('IJK'.includes(letter)) {
        if (ijk >= 4) id += Math.floor((ijk - 4) / 3) * 3
        if (id <= ijk) id += 3
        ijk = id
      }
      if (args[id] !== undefined || id > 33 || !Number.isFinite(value) || Math.abs(value) > 1e8)
        fail('Invalid or repeated G65 argument.')
      args[id] = value * (raw.includes('.') || 'DEFHMST'.includes(letter) ? 1 : metric ? 0.001 : 0.0001)
    } else fail('Invalid call parameter ' + letter + '.')
  }
  const count = repeat ?? 1
  if (
    !target ||
    target < 1 ||
    !Number.isSafeInteger(target) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 99
  )
    return fail('Use P with a positive program number and L1–99.')
  return { args, target, count }
}

// Resolve control flow on a private register copy. A write becomes visible to
// the operator only when its block runs, never during Graphics or preview.
export function* expand(text: string, ctx: Context): Generator<Instruction> {
  const programs = new Map<number, { text: string; name: string } | null>(),
    cache = new Map<number, ReturnType<typeof unit>>()
  const root: Registers = {}
  for (let n = 1; n <= 33; n++) if (ctx.variables?.[n] !== undefined) root[n] = ctx.variables[n]
  let current = unit(text, ctx.blockDelete),
    locals = root,
    barrier = false
  // G65 gets its own local bank. Share one immutable display snapshot across
  // adjacent blocks until the bank changes or the call returns.
  let frame: Registers | undefined
  const capture = () => {
    frame = locals === root ? undefined : { ...locals }
  }
  const globals = { ...ctx.variables }
  const calls: { caller: typeof current; at: number; entry: number; left: number; locals: Registers }[] = []
  const metric = ctx.settings ? ctx.settings[9] === 'MM' : ctx.modal.metric
  let visits = 0,
    chars = 0,
    loaded = false
  for (let line = 0; line < current.rows.length; line++) {
    const fail: Fail = (msg) => {
      throw new ProgramError(line, msg, current.file)
    }
    const row = current.rows[line]
    let code = row.code
    if (++visits > 600000 || (chars += code.length) > 4 * 1024 * 1024)
      fail('Program expansion limit exceeded.')
    barrier ||= row.barrier
    if (!code || code === '%') continue
    const reader = (v: string) => new Reader(v, locals, globals, fail)
    const dest = (id: number) => {
      const at = current.labels.get(id)
      return at === undefined || at < 0 ? fail('Expected a unique N label for ' + id + '.') : at
    }
    if (code.startsWith('WHILE') || code.startsWith('END')) {
      const jump = current.jumps.get(line)
      if (jump === undefined) return fail('Use WHILE [condition] DOn and ENDn, n = 1–3.')
      if (code.startsWith('END')) line = jump - 1
      else if (!reader(code.slice(5, -3)).exact()) line = jump
      barrier = true
      continue
    }
    if (code.startsWith('IF[')) {
      const r = reader(code.slice(2))
      const condition = r.atom(),
        tail = r.s.slice(r.i)
      if (!/^(THEN|GOTO)/.test(tail)) fail('Expected THEN or GOTO.')
      if (!condition) continue
      code = tail.replace(/^THEN/, '')
    }
    if (code.startsWith('GOTO')) {
      line = dest(reader(code.slice(4)).exact()) - 1
      barrier = true
      continue
    }
    if (code.startsWith('#')) {
      const r = reader(code)
      if (code.startsWith('#3000=')) fail('Programmed alarm ' + code.slice(6))
      const id = r.key(0)
      if (!id) fail('#0 is read-only.')
      r.require('=')
      const v = r.exact()
      const bank = id < 100 ? locals : globals
      if (Number.isNaN(v)) delete bank[id]
      else bank[id] = v
      if (bank === locals) capture()
      yield {
        code: '',
        frame,
        line,
        file: current.file,
        barrier,
        write: { id, value: Number.isNaN(v) ? undefined : v },
      }
      barrier = false
      continue
    }
    if (/[#\[]/.test(code)) code = reader(code).addresses()
    const call = code.match(/^(G0*65|M0*9[78])(?![\d.])/)
    if (call) {
      const macro = call[0][0] === 'G',
        local = call[0].endsWith('97')
      const { args, target, count } = callWords(code.slice(call[0].length), macro, metric, fail)
      if (calls.length >= (macro ? 9 : 5)) fail('Subprogram nesting limit.')
      let next = current,
        entry = 0
      if (local) entry = dest(target)
      else {
        if (!loaded) {
          for (const p of ctx.library ?? []) {
            const m = p.text.match(/^\s*O(\d+)\b/im)
            if (m) {
              const id = Number(m[1])
              programs.set(id, programs.has(id) ? null : p)
            }
          }
          loaded = true
        }
        const source = programs.get(target)
        if (!source) return fail('Expected a unique O' + target + ' program in the library.')
        if (!cache.has(target)) cache.set(target, unit(source.text, ctx.blockDelete, source.name))
        next = cache.get(target)!
      }
      calls.push({ caller: current, at: line, entry, left: count, locals })
      if (macro) {
        locals = args
        capture()
      }
      current = next
      line = entry - 1
      barrier = true
      continue
    }
    if (/^M0*99$/.test(code)) {
      const call = calls.at(-1)
      if (!call) return fail('M99 without a subprogram call.')
      if (--call.left) line = call.entry - 1
      else {
        line = call.at
        current = call.caller
        locals = call.locals
        capture()
        calls.pop()
      }
      barrier = true
      continue
    }
    if (calls.length && /M0*(?:30|2)(?![\d.])/.test(code)) fail('Use M99 to return from a subprogram.')
    yield { code, line, file: current.file, barrier, frame }
    barrier = false
  }
  if (calls.length) throw new ProgramError(calls[0].at, 'Subprogram needs M99.')
}
