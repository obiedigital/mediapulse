import csvText from '../../data/orange_media_placements_jul_oct_2026.csv?raw';
import { parseCsv } from './parse';

export const BASE_CSV_NAME = 'orange_media_placements_jul_oct_2026.csv';
export const BASE_ROWS = parseCsv(csvText, 'base').rows;
