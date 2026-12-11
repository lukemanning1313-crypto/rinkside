import type { Drill } from '../../model/types.ts';
import { coreDrills } from './core.ts';
import { skillsDrills } from './skills.ts';
import { attackDrills } from './attack.ts';
import { gamesDrills } from './games.ts';
import { funADrills } from './funA.ts';
import { funBDrills } from './funB.ts';
import { fourADrills } from './fourA.ts';
import { fourBDrills } from './fourB.ts';

export const drillBank: Drill[] = [...coreDrills, ...skillsDrills, ...attackDrills, ...gamesDrills, ...funADrills, ...funBDrills, ...fourADrills, ...fourBDrills];
