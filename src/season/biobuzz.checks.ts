/**
 * Stage 1 "Done when": every measurement matches the manual within its stated
 * 1 inch tolerance. Each check measures the built 3D model and compares it with
 * the number printed in the manual. The numbers are typed in again here, not
 * imported, so that a mistake in biobuzz.ts cannot hide.
 */
import type { FieldCheck, FieldProbe } from '../field/check';

const GENERAL = 1; // M 9.1: "+/- 1 in." unless noted

type Row = [name: string, source: string, manual: number, tolerance: number, measure: FieldCheck['measure'], cad?: FieldCheck['cad']];
const inches = (group: string, rows: Row[]): FieldCheck[] =>
  rows.map(([name, source, manual, tolerance, measure, cad]) => ({ group, name, source, manual, tolerance, measure, unit: 'in', ...(cad && { cad }) }));

const midBall = (p: FieldProbe, name: string) => p.size(name).z;

export const biobuzzChecks: readonly FieldCheck[] = [
  ...inches('Field', [
    ['Inside of walls, left to right', '9.2', 144, GENERAL,
      (p) => p.box('perimeter/rail-top-right').min.x - p.box('perimeter/rail-top-left').max.x,
      { value: 141.17, note: 'The manual rounds this to "approximately 144". FIRST\'s official CAD measures 141.17.' }],
    ['Inside of walls, audience to far', '9.2', 144, GENERAL,
      (p) => p.box('perimeter/rail-top-far').min.y - p.box('perimeter/rail-top-audience').max.y,
      { value: 141.17, note: 'The manual rounds this to "approximately 144". FIRST\'s official CAD measures 141.17.' }],
    ['Tile width', '9.2', 24, GENERAL, (p) => p.size('floor/tile-C3').x],
    ['Tile thickness', '9.2', 0.59, 0.05, (p) => p.size('floor/tile-C3').z],
  ]),
  {
    group: 'Field', name: 'Number of tiles', source: '9.2', manual: 36, tolerance: 0, unit: 'count',
    measure: (p) => p.meshes().filter((m) => m.name.startsWith('floor/tile-')).length,
  },
  ...inches('Zones', [
    ...(['red', 'blue'] as const).flatMap((a): Row[] => [
      [`Loading zone width, ${a}`, '9.3', 23, GENERAL, (p) => p.size(`loading-zone-${a}`).y],
      [`Loading zone depth, ${a}`, '9.3', 11, 0.125, (p) => p.size(`loading-zone-${a}`).x],
      [`Garden length, ${a}`, '9.3', 23, GENERAL, (p) => p.size(`garden-${a}`).x],
      [`Garden width, ${a}`, '9.3', 2, 0.125, (p) => p.size(`garden-${a}`).y],
      [`Alliance area width, ${a}`, '9.3', 97, GENERAL, (p) => p.size(`alliance-area-${a}`).y],
      [`Alliance area depth, ${a}`, '9.3', 54, GENERAL, (p) => p.size(`alliance-area-${a}`).x],
    ]),
  ]),
  ...inches('Hive', [
    ['Frame width', '9.6.1', 49.46, GENERAL, (p) => p.size('hive-frame/foot-*').x],
    ['Frame depth', '9.6.1', 38.95, GENERAL, (p) => p.size('hive-frame/foot-*').y],
    ['Pivot height', '9.6.1', 43.95, GENERAL, (p) => (p.box('hive-frame/pivot-red').min.z + p.box('hive-frame/pivot-red').max.z) / 2],
    ['Hive center to center', 'Fig 9-10', 25.5, GENERAL, (p) => p.element('hive-blue').position.x - p.element('hive-red').position.x],
    ...(['red', 'blue'] as const).flatMap((a): Row[] => {
      const up = a === 'red' ? 'audience' : 'scoring';
      const down = a === 'red' ? 'scoring' : 'audience';
      const skins = (end: string) => ['floor', 'wall-left', 'wall-right', 'roof-left', 'roof-right'].map((n) => `hive-${a}/${end}-${n}`);
      return [
        [`Hive length, ${a}`, 'Fig 9-9', 42.91, GENERAL, (p) => {
          const b = p.localBox(`hive-${a}/audience-ring-opening`, `hive-${a}/scoring-ring-opening`);
          return b.max.y - b.min.y;
        }],
        [`Gap between cells, ${a}`, 'Fig 9-9', 18.84, GENERAL, (p) =>
          p.localBox(`hive-${a}/scoring-ring-back`).min.y - p.localBox(`hive-${a}/audience-ring-back`).max.y],
        [`Cell depth, ${a}`, 'Fig 9-9', 12.04, GENERAL, (p) => {
          const b = p.localBox(`hive-${a}/${up}-ring-opening`, `hive-${a}/${up}-ring-back`);
          return b.max.y - b.min.y;
        }],
        [`Cell opening width, ${a}`, 'Fig 9-11', 20, GENERAL, (p) => {
          const b = p.localBox(...skins(up));
          return b.max.x - b.min.x;
        }],
        [`Cell opening height, ${a}`, 'Fig 9-11', 14, GENERAL, (p) => {
          const b = p.localBox(...skins(up));
          return b.max.z - b.min.z;
        }],
        [`Cell side wall height, ${a}`, 'Fig 9-11', 7.61, GENERAL, (p) => {
          const b = p.localBox(`hive-${a}/${up}-wall-left`);
          return b.max.z - b.min.z;
        }],
        [`Raised opening, bottom, ${a}`, 'Fig 9-10', 53.5, 0.5, (p) => openingEdge(p, a, up).bottom],
        [`Raised opening, top, ${a}`, 'Fig 9-10', 65.6, GENERAL, (p) => openingEdge(p, a, up).top],
        [`Lowest point of hive, ${a}`, 'Fig 9-10', 30.6, GENERAL, (p) => p.box(`hive-${a}/${down}-ring-opening`).min.z],
      ];
    }),
  ]),
  ...(['red', 'blue'] as const).map((a): FieldCheck => ({
    group: 'Hive', name: `Hive tilt, ${a}`, source: 'Fig 9-10', manual: 30, tolerance: 1, unit: 'deg',
    measure: (p) => {
      const up = a === 'red' ? 'audience' : 'scoring';
      const [backLeft, , frontRight, frontLeft] = p.points(`hive-${a}/${up}-floor`);
      void frontRight;
      const rise = frontLeft!.z - backLeft!.z;
      const run = Math.abs(frontLeft!.y - backLeft!.y);
      return (Math.atan2(rise, run) * 180) / Math.PI;
    },
  })),
  ...inches('Flowers', (['red', 'audience', 'blue', 'far'] as const).flatMap((id): Row[] => {
    const f = `flower-${id}`;
    return [
      [`Top height, ${id}`, '9.7', 21.5, 0.25, (p) => p.box(`${f}/ring-top`).max.z],
      [`Top opening, ${id}`, '9.7', 4, GENERAL, (p) => p.hole(`${f}/ring-top`)],
      [`Backstop height, ${id}`, '9.7', 1.25, GENERAL, (p) => p.box(`${f}/backstop-back`).max.z - p.box(`${f}/ring-top`).max.z],
      [`Pickup opening height, ${id}`, '9.7', 3.55, GENERAL, (p) => p.box(`${f}/ring-middle`).min.z - p.box(`${f}/ring-lower`).max.z],
      [`Pickup opening depth, ${id}`, '9.7', 3.57, GENERAL, (p) => p.localBox(`${f}/ring-lower`).max.x - p.localBox(`${f}/post-1`).max.x],
      [`Lower ring thickness, ${id}`, 'Fig 9-12', 0.43, 0.1, (p) => p.size(`${f}/ring-lower`).z],
      [`Lower ring opening, ${id}`, '9.7', 2.79, 0.1, (p) => p.hole(`${f}/ring-lower`)],
      [`Center to front edge, ${id}`, 'Fig 9-12', 2.4, GENERAL, (p) => p.localBox(`${f}/ring-top`).max.x],
      [`Center to backstop, ${id}`, 'Fig 9-12', 1.89, GENERAL, (p) => -p.localBox(`${f}/backstop-back`).max.x],
    ];
  })),
  ...inches('AprilTags', [
    ['Tag size', '9.9', 3.25, 0.05, (p) => p.localBox('hive-red/tag-34').getSize(p.size('hive-red/tag-34')).x],
    ['Inner tag to cluster center', 'Fig 9-15', 2.75, 0.05, (p) => Math.abs(centerX(p, 'hive-red/tag-35'))],
    ['Outer tag to cluster center', 'Fig 9-15', 6.5, 0.05, (p) => Math.abs(centerX(p, 'hive-red/tag-34'))],
    ['Cell opening to tag center', 'Fig 9-15', 9.938 - 2.75, 0.05, (p) => {
      const tag = p.localBox('hive-red/tag-34');
      return (tag.min.y + tag.max.y) / 2 - p.localBox('hive-red/audience-ring-opening').min.y;
    }],
  ]),
  ...inches('Balls', [
    ['Pollen size', '9.8', 2.8, 0.05, (p) => midBall(p, 'flower-red/pollen-1')],
    ['Nectar size', '9.8', 3.6, 0.05, (p) => midBall(p, 'tray-red/nectar-1')],
  ]),
  ...([['Pollen', 'pollen', 40], ['Red nectar', 'nectar-red', 8], ['Blue nectar', 'nectar-blue', 8]] as const)
    .map(([name, key, manual]): FieldCheck => ({
      group: 'Balls', name: `${name} count`, source: '9.8', manual, tolerance: 0, unit: 'count',
      measure: (p) => p.count(key),
    })),
];

function centerX(p: FieldProbe, name: string): number {
  const b = p.localBox(name);
  return (b.min.x + b.max.x) / 2;
}

/** Height of the bottom edge and the peak of a cell's opening above the tiles. */
function openingEdge(p: FieldProbe, a: string, end: string) {
  const floor = p.points(`hive-${a}/${end}-floor`);
  const roof = p.points(`hive-${a}/${end}-roof-left`);
  return {
    bottom: Math.max(...floor.map((v) => v.z)),
    top: Math.max(...roof.map((v) => v.z)),
  };
}
