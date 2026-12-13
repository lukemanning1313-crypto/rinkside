import type { Drill } from '../../model/types.ts';
import { coreDrills } from './core.ts';
import { skillsDrills } from './skills.ts';
import { attackDrills } from './attack.ts';
import { gamesDrills } from './games.ts';
import { funADrills } from './funA.ts';
import { funBDrills } from './funB.ts';
import { fourADrills } from './fourA.ts';
import { fourBDrills } from './fourB.ts';
import { teamADrills } from './teamA.ts';
import { teamBDrills } from './teamB.ts';
import { defendDrills } from './defend.ts';
import { levelsDrills } from './levels.ts';
import { pairsDrills } from './pairs.ts';
import { openerDrills } from './openers.ts';
import { goalieDrills } from './goalies.ts';
import { basicsDrills } from './basics.ts';
import { lessonDrills } from './lessons.ts';
import { coachNotes } from './coachNotes.ts';

const all: Drill[] = [...coreDrills, ...skillsDrills, ...attackDrills, ...gamesDrills, ...funADrills, ...funBDrills, ...fourADrills, ...fourBDrills, ...teamADrills, ...teamBDrills, ...defendDrills, ...levelsDrills, ...pairsDrills, ...openerDrills, ...goalieDrills, ...basicsDrills, ...lessonDrills];

export const drillBank: Drill[] = all.map((d) => {
  const n = coachNotes[d.id];
  return n ? { ...d, why: d.why ?? n[0], noGoalie: d.noGoalie ?? n[1] } : d;
});
