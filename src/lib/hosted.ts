import 'server-only';

/**
 * True only on flone.run, where the plans and the beta sign-up are shown. A
 * self-hosted Flone is free, so its pages must never quote a price.
 */
export function isHosted(): boolean {
  return process.env.FLONE_HOSTED === 'true';
}
