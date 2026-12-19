import type { Pendant } from '../../panel/pendant'
import type { ReactNode } from 'react'
export type Field = [
  string,
  number | string | undefined,
  number?,
  number?,
  string?,
  string?,
  number?,
  string?,
]
export type Template = { key: string; n: string; f: Field[]; x?: string }
export type Reference = {
  template(key: string, values?: Record<string, number | string>): Template
  list(state: unknown): { n: string; k: string; d?: number }[]
  defaults(field: Field): number | string | undefined
  set(field: Field, values: Record<string, number | string>, text: string): string
  inventory(): Template[]
  Directory(props: { e: unknown }): ReactNode
  Form(props: { s: unknown }): ReactNode
  generate(s: unknown, key: string, values: unknown): string[]
}
export type Session = {
  state: { p: string; t: string | null; v: Record<string, number | string>; tr: number; out: number | null }
  facade: unknown
  refresh(): Reference
  handle(key: string): boolean
  open(): void
  generate(): string[] | null
}
export function createReference(s: Pendant): Reference
export function createSession(s: Pendant): Session
