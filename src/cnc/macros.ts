// Bounded interpreter for numeric local variables and IF/GOTO.
// Keep original line numbers for alarms, graphics and single block.
export function* macroLines(
  lines: string[],
  blockDelete: boolean,
  fail: (line: number, message: string) => never,
) {
  const vars = new Map<number, number>(),
    labels = new Map<number, number>()
  const clean = (s: string) =>
    s
      .toUpperCase()
      .replace(/\([^()]*\)/g, '')
      .split(';')[0]
      .trim()
  lines.forEach((raw, i) => {
    const m = /^N(\d+)/.exec(clean(raw))
    if (m) labels.set(+m[1], labels.has(+m[1]) ? -1 : i)
  })
  const calls: { from: number; target: number; remaining: number }[] = []
  let budget = 2000000,
    steps = 0
  for (let line = 0; line < lines.length; line++) {
    const raw = lines[line]
    if (++steps > 100000 || (budget -= raw.length) < 0) fail(line, 'Macro expansion limit reached.')
    let code = clean(raw)
    if (code.startsWith('/') && blockDelete) continue
    const local = code.replace(/^\/\s*/, '').replace(/^N\d+\s*/, '')
    const call = /^M97\s*P(\d+)(?:\s*L(\d+))?$/.exec(local)
    if (call) {
      const target = labels.get(+call[1]) ?? fail(line, 'Missing local subprogram.')
      const remaining = Number(call[2] ?? 1)
      if (target < 0 || remaining < 1 || remaining > 99 || calls.length >= 8)
        fail(line, 'Invalid M97 target, count or nesting.')
      calls.push({ from: line, target, remaining })
      line = target - 1
      continue
    }
    if (local === 'M99') {
      const frame = calls.at(-1) ?? fail(line, 'M99 requires a local call.')
      if (--frame.remaining > 0) line = frame.target - 1
      else {
        calls.pop()
        line = frame.from
      }
      continue
    }
    if (calls.length && /M0?(2|30)(?!\d)/.test(local)) fail(line, 'Missing M99 before program end.')
    if (!/[#\[]|GOTO/.test(code)) {
      yield { line, raw }
      continue
    }
    code = code.replace(/^\/\s*/, '').replace(/^N\d+\s*/, '')
    const error = (m: string): never => fail(line, m)
    const check = (v: number) =>
      Number.isFinite(v) && Math.abs(v) <= 1e8 ? v : error('Macro value out of range.')
    function expr(source: string) {
      let pos = 0
      const take = (re: RegExp) => {
        const m = re.exec(source.slice(pos))
        if (m) pos += m[0].length
        return m?.[1]
      }
      function parse(min = 0, depth = 0): number {
        if (depth > 32) error('Expression too deep.')
        const atom = take(/^\s*(#\d+|\d+\.?\d*|\.\d+|\[|\+|-)/) ?? error('Expected a macro value.')
        let v: number
        if (atom === '[') {
          v = parse(0, depth + 1)
          if (!take(/^\s*(\])/)) error('Missing ]')
        } else if (atom === '-' || atom === '+') v = (atom === '-' ? -1 : 1) * parse(3, depth + 1)
        else if (atom[0] === '#') v = vars.get(+atom.slice(1)) ?? error('Unset variable ' + atom)
        else v = check(+atom)
        for (;;) {
          const before = pos,
            op = take(/^\s*([+\-*/])/)
          const prec = op === '*' || op === '/' ? 2 : 1
          if (!op || prec < min) {
            pos = before
            break
          }
          const b = parse(prec + 1, depth + 1)
          v = check(op === '+' ? v + b : op === '-' ? v - b : op === '*' ? v * b : v / b)
        }
        return v
      }
      const v = parse()
      if (source.slice(pos).trim()) error('Unsupported macro expression.')
      return v
    }
    const set = /^#(\d+)\s*=\s*(.+)$/.exec(code)
    if (set) {
      const id = +set[1]
      if (!((id >= 1 && id <= 33) || (id >= 100 && id <= 199)))
        error('Supported variables are #1–33 and #100–199.')
      vars.set(id, expr(set[2]))
      continue
    }
    const jump = /^(?:IF\s*\[(.+?)\s*(EQ|NE|GT|GE|LT|LE)\s*(.+)\]\s*)?GOTO\s*(\d+)$/.exec(code)
    if (jump) {
      if (jump[1]) {
        const a = expr(jump[1]),
          b = expr(jump[3])
        if (
          !(
            { EQ: a === b, NE: a !== b, GT: a > b, GE: a >= b, LT: a < b, LE: a <= b } as Record<
              string,
              boolean
            >
          )[jump[2]]
        )
          continue
      }
      const target = labels.get(+jump[4]) ?? error('Missing N label.')
      if (target < 0) error('Duplicate jump target.')
      line = target - 1
      continue
    }
    const expanded = code.replace(/#\d+|\[[^\[\]]+\]/g, (x) => expr(x).toFixed(9))
    yield { line, raw: expanded }
  }
  if (calls.length) fail(calls[0].from, 'Missing M99.')
}
