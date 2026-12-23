import type { IconName } from './types';

/** Line icons on a 24 by 24 grid. */
export const ICONS: Record<IconName, string> = {
  laptop: 'M5.5 5.5h13v9.5h-13z M3 18.5h18',
  browser: 'M3.5 5h17v14h-17z M3.5 9.2h17 M6.2 7.1h.01 M8.8 7.1h.01',
  chip: 'M7 7h10v10H7z M10 3.5V7 M14 3.5V7 M10 17v3.5 M14 17v3.5 M3.5 10H7 M3.5 14H7 M17 10h3.5 M17 14h3.5',
  switch: 'M3 7.5h18v9H3z M7 11h5.5 M10.8 9.4l1.8 1.6-1.8 1.6 M17 13.4h-5.5 M13.2 11.8l-1.8 1.6 1.8 1.6',
  router:
    'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M12 6v4 M10.6 7.4L12 6l1.4 1.4 M12 18v-4 M10.6 16.6L12 18l1.4-1.4 M10 12H6 M8.6 10.6L10 12l-1.4 1.4 M14 12h4 M15.4 10.6L14 12l1.4 1.4',
  internet:
    'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M3.5 12h17 M12 3.5c3.4 3 3.4 14 0 17 M12 3.5c-3.4 3-3.4 14 0 17',
  balancer: 'M3 12h6.5 M9.5 12l7-6 M9.5 12h7.5 M9.5 12l7 6 M19 5.2h.01 M19.4 12h.01 M19 18.8h.01',
  server: 'M4 4.5h16v6.5H4z M4 13h16v6.5H4z M7.2 7.8h.01 M7.2 16.3h.01',
  resolver: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M15.4 15.4l5.1 5.1',
  nameserver: 'M6 3.5h8.5L18.5 7.5v13H6z M14.5 3.5v4h4 M9 12h6.5 M9 16h6.5',
};
