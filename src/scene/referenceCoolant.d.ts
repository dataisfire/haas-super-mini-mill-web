import type { Group } from 'three'
import type { Controller } from '../cnc/controller'
export function referenceCoolant(parent: Group, outlets: number[][]): (s: Controller, dt: number) => void
