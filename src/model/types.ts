// The drill format. Everything the app draws, animates, plans and prints comes from these shapes.
// Coordinates are in FEET on a 200 x 85 ft rink: x runs left to right (0..200), y top to bottom (0..85).

export type P = [number, number];

export type AgeGroup = '8U' | '10U' | '12U' | '14U' | '16U' | '18U' | 'Adult';
export const AGE_GROUPS: AgeGroup[] = ['8U', '10U', '12U', '14U', '16U', '18U', 'Adult'];

export type Category =
  | 'warmup'
  | 'skating'
  | 'puck-skills'
  | 'passing'
  | 'shooting'
  | 'transition'
  | 'defending'
  | 'small-area'
  | 'systems'
  | 'goalie'
  | 'cooldown';

export const CATEGORIES: { id: Category; label: string; color: string }[] = [
  { id: 'warmup', label: 'Warm-up', color: '#8A93A3' },
  { id: 'skating', label: 'Skating', color: '#2E9C94' },
  { id: 'puck-skills', label: 'Puck skills', color: '#0F8BB0' },
  { id: 'passing', label: 'Passing', color: '#1F4FD8' },
  { id: 'shooting', label: 'Shooting', color: '#C2410C' },
  { id: 'transition', label: 'Transition', color: '#4338CA' },
  { id: 'defending', label: 'Defending', color: '#4D7C0F' },
  { id: 'small-area', label: 'Small-area game', color: '#D7263D' },
  { id: 'systems', label: 'Systems', color: '#7A5AF8' },
  { id: 'goalie', label: 'Goalie', color: '#0E7490' },
  { id: 'cooldown', label: 'Cool-down', color: '#8A93A3' },
];

export type Level = 'intro' | 'core' | 'advanced';
export const LEVELS: { id: Level; label: string }[] = [
  { id: 'intro', label: 'Simple' },
  { id: 'core', label: 'Standard' },
  { id: 'advanced', label: 'Advanced' },
];
/** How far past the basics this coach likes to go. */
export type DrillStyle = 'simple' | 'mix' | 'advanced';

/** full = whole sheet; half = x 100..200; zone = x 125..200 (attacking zone); neutral = x 75..125 */
export type IceArea = 'full' | 'half' | 'zone' | 'neutral';

export type TokenKind = 'player' | 'opponent' | 'goalie' | 'coach';
export interface Token {
  id: string;
  kind: TokenKind;
  /** Short label drawn in the circle: F1, D2, X, G, C, or a jersey number */
  label: string;
  x: number;
  y: number;
}

export type ObjectKind = 'puck' | 'cone' | 'net' | 'tire' | 'pucks';
export interface RinkObject {
  id: string;
  kind: ObjectKind;
  x: number;
  y: number;
  /** Degrees, for nets. 0 = mouth facing left (like the right-hand net). */
  rot?: number;
}

/**
 * skate = forward skating, solid line. carry = skating with the puck, wavy line.
 * backward = backward skating, line with hash ticks. pass = dashed. shot = double line.
 */
export type LineKind = 'skate' | 'carry' | 'backward' | 'pass' | 'shot';
export const MOVE_KINDS: LineKind[] = ['skate', 'carry', 'backward'];

export interface DrillLine {
  id: string;
  kind: LineKind;
  /** Control points in feet. First point = where it starts. Two points draws straight; more draws a smooth curve. */
  pts: P[];
  /** Which step (0-based) this line plays in. Lines in the same step play at the same time. */
  step: number;
  /** Token that skates this line (required for skate / carry / backward). */
  actor?: string;
  /** Puck that travels on this pass or shot. Optional: defaults to the puck nearest the line's start. */
  puck?: string;
  /** Seconds to wait after the step starts before this line begins. */
  delay?: number;
  /** Draws a stop bar at the end (hard stop). */
  stop?: boolean;
}

export interface GameRules {
  teams: string;
  area: string;
  scoring: string;
  rounds: string;
  constraints: string[];
  /** The one signature wild rule that makes the game fun (shown highlighted). */
  twist?: string;
}

export interface Drill {
  id: string;
  name: string;
  /** One or two plain sentences: what happens. */
  summary: string;
  category: Category;
  ages: AgeGroup[];
  level: Level;
  /** Typical minutes in a practice */
  minutes: number;
  ice: IceArea;
  /** Skaters needed to run it well (not counting goalies) */
  players: { min: number; max: number };
  goalies: number;
  /** How to run it with no goalie. Missing on a drill that has goalies = don't run it without one. */
  noGoalie?: string;
  /** Where it shows up in a game: one plain line from a coach. */
  why?: string;
  equipment: string[];
  coachingPoints: string[];
  progressions: string[];
  /** Step labels. Its length is the number of steps. */
  steps: string[];
  tokens: Token[];
  objects: RinkObject[];
  lines: DrillLine[];
  game?: GameRules;
  tags: string[];
  source?: 'bank' | 'custom';
  /** A video or page the coach saved with it. */
  link?: string;
  /** Key of a photo kept on this device (a whiteboard, a page from a book). Never travels in a shared link. */
  photo?: string;
  /** Deleted by the coach but still in a practice: out of the library, kept so the practice stays whole. */
  removed?: boolean;
  updatedAt?: number;
}

/** How a drill went, tapped in after practice. Feeds auto-build and the drill's history. */
export type Rating = 'hit' | 'ok' | 'flop';

/** What the day calls for. Missing = a regular practice. */
export type PlanDay = 'pregame' | 'games' | 'hard';

/** One group the whole way, or small groups rotating through stations. */
export type PlanFormat = 'group' | 'stations';

export interface PlanItem {
  id: string;
  drillId: string;
  minutes: number;
  notes?: string;
  /** Extra drills run at the same time as stations. */
  stations?: string[];
  /** Groups move through the stations; minutes cover the whole rotation. Missing = they just run side by side. */
  rotate?: boolean;
  /** Which coach runs each station, in station order. They stay put while the groups move. */
  leads?: string[];
  rating?: Rating;
  /** For a rotation: how each station went, by drill id. */
  stationRatings?: Record<string, Rating>;
}

export interface Plan {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  start: string; // HH:MM
  focus: string;
  age: AgeGroup;
  ice: IceArea;
  players: number;
  /** Goalies coming. Missing = the coach hasn't said. */
  goalies?: number;
  /** Simple, a mix, or beyond the basics. */
  style?: DrillStyle;
  format?: PlanFormat;
  day?: PlanDay;
  /** Length the coach asked for, when it isn't the season's usual ice time. */
  iceMinutes?: number;
  items: PlanItem[];
  notes?: string;
  seasonId?: string;
  /** Set when the coach looks back on the practice. */
  reviewedAt?: number;
  /** "Remember for next time" */
  review?: string;
  /** Practice was called off; don't count it. */
  cancelled?: boolean;
  updatedAt: number;
}

export interface Player {
  id: string;
  name: string;
  number: string;
  position: 'F' | 'D' | 'G';
  line?: string;
}

export interface PracticeNote {
  id: string;
  planId?: string;
  drillId?: string;
  at: number;
  text?: string;
  /** Key of an audio blob in storage */
  audioKey?: string;
  playerIds?: string[];
}

export interface Attendance {
  planId: string;
  present: string[];
}

/** One regular practice time, e.g. every Tuesday 17:00 for 60 minutes. */
export interface SeasonSlot {
  dow: number; // 0 = Sunday
  start: string; // HH:MM
  minutes: number;
  ice: IceArea;
}

export interface Season {
  id: string;
  name: string;
  start: string; // YYYY-MM-DD
  end: string;
  age: AgeGroup;
  players: number;
  goalies?: number;
  style?: DrillStyle;
  /** Missing = stations for big young groups, one group otherwise. */
  format?: PlanFormat;
  slots: SeasonSlot[];
  /** Dates with no practice (holidays, no ice). */
  skip: string[];
  /** Game days, so the practice before one can be a light one. */
  games?: SeasonGame[];
}

export interface SeasonGame {
  date: string; // YYYY-MM-DD
  /** Who it's against. */
  vs?: string;
}

export interface SeasonWeek {
  id: string;
  seasonId?: string;
  weekOf: string; // YYYY-MM-DD (Monday)
  focus: string;
  skills: Category[];
  /** What to watch for this week */
  note?: string;
}

export interface Settings {
  /** 12U or U13. Missing = follow the device's language. */
  ageNames?: 'us' | 'intl';
  /** Distances in the drill text. Missing = follow the device's language. */
  units?: 'ft' | 'm';
  teamName: string;
  accent: string;
  defaultAge: AgeGroup;
  /** Usual number of skaters; drives the drill library's default filter and new plans. */
  groupSize?: number;
  /** Goalies who usually come. Missing = not set yet. */
  goalies?: number;
  style?: DrillStyle;
  /** When the coach last saved a backup file. */
  lastBackup?: number;
  modules: { roster: boolean; season: boolean; notes: boolean; sharing: boolean };
}
