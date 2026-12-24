/** Side of one map tile in px. */
export const TILE_SIZE = 32;

/** Longest frame delta the world simulates, so a stalled frame cannot teleport an actor or burn a timer. */
export const MAX_FRAME_DELTA_MS = 250;
/** Game-ms the interact key stays dead after a dialogue ends, so the press that closed it, or a
 *  quick one after it, does not open it again. */
export const INTERACT_COOLDOWN_MS = 300;
