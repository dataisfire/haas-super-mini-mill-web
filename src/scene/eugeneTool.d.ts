import type { Group } from 'three'
export function referenceTool(parent: Group, descriptor: unknown): Group
export function disposeReference(group: Group): void
export function buildTool(parent: Group, descriptor: unknown, assets: unknown): Group
