import type { Drill } from '../../model/types.ts';
import { coreDrills } from './core.ts';
import { skillsDrills } from './skills.ts';
import { attackDrills } from './attack.ts';
import { gamesDrills } from './games.ts';

export const drillBank: Drill[] = [...coreDrills, ...skillsDrills, ...attackDrills, ...gamesDrills];
