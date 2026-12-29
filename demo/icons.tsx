const paths = {
  layers: 'M2 7 12 2l10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 2.8c-.7.3-1 1-1 2.2m0 3h.01',
  reset: 'M3 4v6h6M3.5 10a9 9 0 1 1 2 8',
  play: 'm7 4 12 8-12 8Z',
  cube: 'm12 2 9 5v10l-9 5-9-5V7l9-5Zm0 20V12L3 7m9 5 9-5M7.5 4.5l9 5',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 5.5 5 5',
  plant: 'M3 21V4h4v9l7-4v4l7-4v12H3Zm5-4h1m3 0h1m3 0h1',
  drop: 'm6 9 6 6 6-6',
  refresh: 'M20 4v6h-6M4 20v-6h6m10-4a8.2 8.2 0 0 0-15-3m-1 7a8.2 8.2 0 0 0 15 3',
  close: 'M6 6l12 12M18 6 6 18',
  tick: 'm5 12 4 4L19 6',
  skip: 'M5 5v7a5 5 0 0 0 5 5h9m-4-4 4 4-4 4',
  warn: 'M12 4 2 21h20L12 4Zm0 6v5m0 3h.01',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',
  eye: 'M2 12c5-9 15-9 20 0-5 9-15 9-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  off: 'M3 3l18 18M9 5.6q8-2 13 6.4l-3 4M5 8l-3 4q5 8 14 6m-6-8a3 3 0 0 0 4 4',
};
export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
