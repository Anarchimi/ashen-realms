/**
 * Presentation preferences the renderer reads every frame. The settings UI
 * writes into this object; the renderer never imports UI code.
 */
export const renderPrefs = {
  /** Screen shake multiplier (0 disables). */
  shake: 1,
  /** Floating damage numbers. */
  damageNumbers: true,
  /** Particle density multiplier 0..1. */
  particles: 1,
  /** Flash/strobe effects multiplier (accessibility). */
  flashes: 1,
  /** How far the camera leans toward the cursor (0 off, 1 normal, 1.5 far). */
  lookAhead: 1,
  /** The gold marker over the tracked objective, and the arrow at the player's feet. */
  questMarker: true,
};
