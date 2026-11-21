import type { VarMap, VarValue } from './types.ts';

type TokenKind =
  | 'num'
  | 'bool'
  | 'str'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  pos: number;
}

export class ExprError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExprError';
  }
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ kind: 'lparen', value: '(', pos: i++ });
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen', value: ')', pos: i++ });
      continue;
    }

    const two = input.slice(i, i + 2);
    if (['&&', '||', '==', '!=', '<=', '>='].includes(two)) {
      tokens.push({ kind: 'op', value: two, pos: i });
      i += 2;
      continue;
    }

    if (['!', '<', '>', '+', '-', '*', '/', '%'].includes(ch)) {
      tokens.push({ kind: 'op', value: ch, pos: i++ });
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i++;
      let str = '';
      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) {
          i++;
        }
        str += input[i++];
      }
      if (input[i] !== quote) {
        throw new ExprError(`Unterminated string literal at position ${start}`);
      }
      i++;
      tokens.push({ kind: 'str', value: str, pos: start });
      continue;
    }

    if (/[0-9]/.test(ch)) {
      const start = i;
      while (i < input.length && /[0-9.]/.test(input[i])) {
        i++;
      }
      const raw = input.slice(start, i);
      if (Number.isNaN(Number(raw))) {
        throw new ExprError(`Invalid number "${raw}" at position ${start}`);
      }
      tokens.push({ kind: 'num', value: raw, pos: start });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        i++;
      }
      const ident = input.slice(start, i);
      if (ident === 'true' || ident === 'false') {
        tokens.push({ kind: 'bool', value: ident, pos: start });
      } else {
        tokens.push({ kind: 'ident', value: ident, pos: start });
      }
      continue;
    }

    throw new ExprError(`Unexpected character "${ch}" at position ${i}`);
  }

  tokens.push({ kind: 'eof', value: '', pos: input.length });
  return tokens;
}

class Parser {
  private idx = 0;
  private readonly tokens: Token[];
  private readonly vars: VarMap;

  constructor(tokens: Token[], vars: VarMap) {
    this.tokens = tokens;
    this.vars = vars;
  }

  parse(): VarValue {
    const val = this.parseOr();
    if (this.peek().kind !== 'eof') {
      throw new ExprError(`Unexpected token "${this.peek().value}"`);
    }
    return val;
  }

  private peek(): Token {
    return this.tokens[this.idx];
  }

  private consume(): Token {
    return this.tokens[this.idx++];
  }

  private matchOp(...ops: string[]): string | null {
    const t = this.peek();
    if (t.kind === 'op' && ops.includes(t.value)) {
      this.idx++;
      return t.value;
    }
    return null;
  }

  private parseOr(): VarValue {
    let left = this.parseAnd();
    while (this.matchOp('||')) {
      const right = this.parseAnd();
      left = Boolean(left) || Boolean(right);
    }
    return left;
  }

  private parseAnd(): VarValue {
    let left = this.parseEq();
    while (this.matchOp('&&')) {
      const right = this.parseEq();
      left = Boolean(left) && Boolean(right);
    }
    return left;
  }

  private parseEq(): VarValue {
    let left = this.parseRel();
    let op: string | null;
    while ((op = this.matchOp('==', '!='))) {
      const right = this.parseRel();
      left = op === '==' ? left === right : left !== right;
    }
    return left;
  }

  private parseRel(): VarValue {
    let left = this.parseAdd();
    let op: string | null;
    while ((op = this.matchOp('<', '<=', '>', '>='))) {
      const right = this.parseAdd();
      const l = Number(left);
      const r = Number(right);
      if (op === '<') left = l < r;
      else if (op === '<=') left = l <= r;
      else if (op === '>') left = l > r;
      else left = l >= r;
    }
    return left;
  }

  private parseAdd(): VarValue {
    let left = this.parseMul();
    let op: string | null;
    while ((op = this.matchOp('+', '-'))) {
      const right = this.parseMul();
      if (op === '+') {
        left =
          typeof left === 'string' || typeof right === 'string'
            ? String(left) + String(right)
            : Number(left) + Number(right);
      } else {
        left = Number(left) - Number(right);
      }
    }
    return left;
  }

  private parseMul(): VarValue {
    let left = this.parseUnary();
    let op: string | null;
    while ((op = this.matchOp('*', '/', '%'))) {
      const right = this.parseUnary();
      const l = Number(left);
      const r = Number(right);
      if (op === '*') left = l * r;
      else if (op === '/') left = r === 0 ? 0 : Math.trunc(l / r);
      else left = r === 0 ? 0 : l % r;
    }
    return left;
  }

  private parseUnary(): VarValue {
    const op = this.matchOp('!', '-');
    if (op === '!') return !Boolean(this.parseUnary());
    if (op === '-') return -Number(this.parseUnary());
    return this.parsePrimary();
  }

  private parsePrimary(): VarValue {
    const t = this.peek();
    if (t.kind === 'num') {
      this.consume();
      return Number(t.value);
    }
    if (t.kind === 'bool') {
      this.consume();
      return t.value === 'true';
    }
    if (t.kind === 'str') {
      this.consume();
      return t.value;
    }
    if (t.kind === 'ident') {
      this.consume();
      if (Object.prototype.hasOwnProperty.call(this.vars, t.value)) {
        return this.vars[t.value];
      }
      return 0;
    }
    if (t.kind === 'lparen') {
      this.consume();
      const inner = this.parseOr();
      if (this.peek().kind !== 'rparen') {
        throw new ExprError('Expected closing ")"');
      }
      this.consume();
      return inner;
    }
    throw new ExprError(`Unexpected token "${t.value || 'EOF'}"`);
  }
}

export function evaluateExpr(expr: string, vars: VarMap): VarValue {
  const trimmed = expr.trim();
  if (!trimmed) return true;
  const tokens = tokenize(trimmed);
  return new Parser(tokens, vars).parse();
}

export function evaluateBooleanExpr(expr: string | undefined, vars: VarMap): boolean {
  if (!expr || !expr.trim()) return true;
  return Boolean(evaluateExpr(expr, vars));
}

export function validateExpr(expr: string): { ok: true } | { ok: false; error: string } {
  try {
    evaluateExpr(expr, {});
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const ASSIGN_RE = /^([a-zA-Z_][a-zA-Z0-9_]*)\s*(\+=|-=|=)\s*(.+)$/;

export function applyEffects(effectsText: string | undefined, vars: VarMap): VarMap {
  const next: VarMap = { ...vars };
  if (!effectsText || !effectsText.trim()) return next;

  const statements = effectsText
    .split(/[;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const stmt of statements) {
    const m = stmt.match(ASSIGN_RE);
    if (!m) {
      throw new ExprError(`Invalid effect assignment "${stmt}"`);
    }
    const [, name, op, rhs] = m;
    const rhsVal = evaluateExpr(rhs, next);
    if (op === '=') {
      next[name] = rhsVal;
    } else if (op === '+=') {
      const prev = Number(next[name] ?? 0);
      next[name] = prev + Number(rhsVal);
    } else {
      const prev = Number(next[name] ?? 0);
      next[name] = prev - Number(rhsVal);
    }
  }
  return next;
}

export function validateEffects(effectsText: string): { ok: true } | { ok: false; error: string } {
  try {
    applyEffects(effectsText, {});
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
