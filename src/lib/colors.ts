import type { Brand } from '../data/types';

/** Orange is the single accent. Competitors are greys so Orange always stands out. */
export const BRAND_COLOR: Record<Brand, string> = {
  Orange: '#FF7900',
  Mascom: '#3A3A3A',
  BTC: '#8A8A8A',
};
export const ORANGE = '#FF7900';
export const INK = '#111111';
export const RANGE_GREY = '#B8B8B8';

/** Neutral ramp for secondary series (months, publications). Darkest first. */
export const GREY_RAMP = ['#1F1F1F', '#4A4A4A', '#767676', '#A3A3A3', '#C8C8C8'];
