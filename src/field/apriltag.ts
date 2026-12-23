/**
 * Draws tags from the 36h11 family.
 * Codes and bit layout: AprilRobotics/apriltag, tag36h11.c (BSD 2-Clause).
 * Only the ids used on a field need to be listed.
 */
const CODES: Record<number, bigint> = {
  30: 0x0000000e2cfda160n, 31: 0x00000002ff497c63n, 32: 0x000000047240671bn, 33: 0x00000005047a2e55n,
  34: 0x0000000635ca87c7n, 35: 0x0000000691254166n, 36: 0x000000068f43d94an, 37: 0x00000006ef24bdb6n,
  38: 0x00000008cdd8f886n, 39: 0x00000009de96b718n, 40: 0x0000000aff6e5a8an, 41: 0x0000000bae46f029n,
  42: 0x0000000d225b6d59n, 43: 0x0000000df8ba8c01n, 44: 0x0000000e3744a22fn, 45: 0x0000000fbb59375dn,
};
const BIT_X = [1, 2, 3, 4, 5, 2, 3, 4, 3, 6, 6, 6, 6, 6, 5, 5, 5, 4, 6, 5, 4, 3, 2, 5, 4, 3, 4, 1, 1, 1, 1, 1, 2, 2, 2, 3];
const BIT_Y = [1, 1, 1, 1, 1, 2, 2, 2, 3, 1, 2, 3, 4, 5, 2, 3, 4, 3, 6, 6, 6, 6, 6, 5, 5, 5, 4, 6, 5, 4, 3, 2, 5, 4, 3, 4];

/** Cells across the black square. The 3.25 in size in the manual is this square. */
export const TAG_CELLS = 8;

/** Rows from the top, true where the cell is white. */
export function tagCells(id: number): boolean[][] {
  const code = CODES[id];
  if (code === undefined) throw new Error(`No 36h11 code listed for AprilTag ${id}`);
  const rows = Array.from({ length: TAG_CELLS }, () => Array<boolean>(TAG_CELLS).fill(false));
  for (let i = 0; i < 36; i++) {
    if ((code >> BigInt(35 - i)) & 1n) rows[BIT_Y[i]!]![BIT_X[i]!] = true;
  }
  return rows;
}
