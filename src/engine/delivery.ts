import type { Delivery, DeliveryMode, HeadPose, RiskItem } from './types';

/**
 * Head-pose gating. Decides HOW the top alert reaches the rider. It never changes
 * the risk score or the alert level, and a critical (L3) alert is never delayed.
 * Hold times are prototype values, not validated.
 */
export const GATING = {
  /** A warning (L2) waits this long for the gaze to return, then adds haptic. */
  warningHoldS: 1,
  /** A caution or info alert (L0, L1) waits this long, then goes out as audio only. */
  lowHoldS: 3,
} as const;

export const DELIVERY_LABEL: Record<DeliveryMode, string> = {
  none: 'No active alert',
  audio_visual: 'Audio + visual',
  deferred: 'Held (rider looking away)',
  audio: 'Audio',
  haptic_audio: 'Haptic + audio',
};

export function decideDelivery(top: RiskItem | null, headPose: HeadPose, lookAwayS: number): Delivery {
  if (top === null) {
    return { mode: 'none', reason: 'No active alert.', holdLeftS: null };
  }
  if (headPose === 'road') {
    return {
      mode: 'audio_visual',
      reason: 'Attention on the forward scene. Visual warnings can rely on the camera.',
      holdLeftS: null,
    };
  }

  // From here the rider is looking away from the road.
  if (top.level === 3) {
    return {
      mode: 'haptic_audio',
      reason: 'Critical alert is never delayed. Rider is looking away, so haptic is added.',
      holdLeftS: null,
    };
  }

  if (top.level === 2) {
    if (lookAwayS < GATING.warningHoldS) {
      return {
        mode: 'deferred',
        reason: 'Warning held briefly while the rider looks away.',
        holdLeftS: GATING.warningHoldS - lookAwayS,
      };
    }
    return {
      mode: 'haptic_audio',
      reason: 'Rider still looking away after the hold, so the warning goes out with haptic.',
      holdLeftS: null,
    };
  }

  if (lookAwayS < GATING.lowHoldS) {
    return {
      mode: 'deferred',
      reason: 'Low-level alert held while the rider looks away.',
      holdLeftS: GATING.lowHoldS - lookAwayS,
    };
  }
  return {
    mode: 'audio',
    reason: 'Rider looked away for a long time, so the low-level alert goes out as audio.',
    holdLeftS: null,
  };
}
