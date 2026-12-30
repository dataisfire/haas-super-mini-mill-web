import type { Group, InstancedMesh, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import type { Controller } from '../cnc/controller'
import type { Blank } from '../cnc/machine'

type Jet = { from: Vector3; to: Vector3; w: number; blocked: boolean; arc?: number }
export interface ChipScene {
  root: Group
  statics: Group
  enclosure: Group
  door: Group
  sides: Group[]
  trough: Group
  saddle: Group
  slide: Group
  jaw: Group
  cover: Group
  part: Group
  trace: Group
  head: Group
  headSurfaces: Object3D[]
  coolant: { pressure?: number; on: boolean; jets: Jet[] }
  material: MeshStandardMaterial
  onTable?: (x: number, z: number, amount: number) => void
  onGlass?: (x: number, y: number, mass: number) => void
  onStockSplash?: (x: number, y: number, speed: number, radius: number) => void
  chipColor: (material: Blank['material']) => number
  random?: () => number
}
type Frame = {
  name: string
  obj: Object3D
  grid: { count: number } | null
  rest: { n: number; cap: number; p: Float32Array; mesh: InstancedMesh }
}
type Particles = { n: number; px: Float32Array; py: Float32Array; pz: Float32Array }
type Moving = Particles & { vx: Float32Array; vy: Float32Array; vz: Float32Array }
export type ChipStats = {
  recuts: number
  flying: number
  drops: number
  runners: number
  rest: Record<string, number>
  tris: string
}
export interface ChipUpdate {
  (s: Controller, dt: number, inspecting?: boolean): boolean
  prepare(): boolean
  runoff(x: number, y: number, z: number): number
  blast(x: number, y: number, z: number): number
  recuts(): number
  stats(): ChipStats
  clear(): void
  debug(): {
    frames: Frame[]
    chips: Moving & { size: Float32Array; wet: Float32Array }
    drops: Moving & { life: Float32Array }
    runners: Particles
    addChip: (
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      size: number,
      wet: number,
    ) => number
    addDrop: (
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      life: number,
      gen: number,
    ) => number
    cast: (
      x: number,
      y: number,
      z: number,
      bx: number,
      by: number,
      bz: number,
    ) => { f: Frame; t: number; x: number; y: number; z: number; px: number; py: number; pz: number } | null
  }
}
export function createChipPhysics(scene: ChipScene): ChipUpdate
export function packedHeight(n: number): number
export function impactResponse(
  alloy: Blank['material'],
  speed: number,
  wet: number,
): { bounce: number; flatten: number }
