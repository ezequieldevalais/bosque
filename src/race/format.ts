// Presentación compartida del juego y del Administrador.
import type { TeamId } from './engine'

export const COLORS: Record<TeamId, [string, string]> = { 1: ['Rojo', '#e5484d'], 2: ['Azul', '#3e63dd'], 3: ['Verde', '#30a46c'] }
export const fmt = (ms: number) => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` }
