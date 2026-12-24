import { CalendarDays, Trophy } from 'lucide-react'

export type WindowName = 'events' | 'trophies' | 'resorts'

export const CLUB_WINDOWS = [
  { name: 'events', label: 'Events & Tournaments', Icon: CalendarDays },
  { name: 'trophies', label: 'Trophy Room', Icon: Trophy },
] as const
