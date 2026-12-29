// A fictional machined guide. Dimensions are millimetres. Project every
// surface with the same two in-plane axes and a vertical height offset.
const point = (x: number, y: number, z = 0) =>
  `${84 + 2.08 * x + 1.58 * y},${191 - 0.64 * x + 0.91 * y - z * 1.8}`;

function Block({ y, width, z, height }: { y: number; width: number; z: number; height: number }) {
  const edge = y + width;
  const top = z + height;
  return (
    <>
      <polygon
        fill="url(#front)"
        points={[
          point(0, edge, z),
          point(190, edge, z),
          point(190, edge, top),
          point(0, edge, top),
        ].join(' ')}
      />
      <polygon
        fill="#8b9994"
        points={[point(0, y, z), point(0, edge, z), point(0, edge, top), point(0, y, top)].join(' ')}
      />
      <polygon
        fill="url(#aluminum)"
        points={[point(0, y, top), point(190, y, top), point(190, edge, top), point(0, edge, top)].join(
          ' ',
        )}
      />
      <path fill="none" stroke="#fff" d={`M${point(0, edge, top - 1)} L${point(190, edge, top - 1)}`} />
    </>
  );
}

function Bore({ x, scale }: { x: number; scale: number }) {
  return (
    <g
      transform={`translate(${point(x, 59)}) matrix(2.08 -.64 1.58 .91 0 0) scale(${scale})`}
      strokeWidth=".55"
    >
      <circle r="7.5" fill="#f7f5f0" />
      <circle r="6.7" fill="url(#bore)" />
      <ellipse rx="4.4" ry="3.5" cy="1.9" cx="-1" fill="#25312f" />
      <path d="M-11 0H11M0-11V11" stroke="#38423e" strokeDasharray="2 1 .6 1" strokeWidth=".35" />
    </g>
  );
}

export function Drawing({ revision }: { revision: string }) {
  const holes = revision === 'A' ? [19, 95, 171] : [19, 70, 120, 171];
  const diameter = revision === 'A' ? 12 : 14;
  return (
    <>
      <svg
        className="drawing"
        viewBox="0 0 680 322"
        role="img"
        aria-label={`Guide rail, revision ${revision}. 190 by 70 millimetres. ${holes.length} mounting holes, diameter ${diameter} millimetres.`}
      >
        <defs>
          <linearGradient id="aluminum" x1="0" x2=".9" y1=".2" y2=".8">
            <stop stopColor="#c6cfcb" />
            <stop offset=".47" stopColor="#f6f7f4" />
            <stop offset=".72" stopColor="#d7dfda" />
            <stop offset="1" stopColor="#bdcbc4" />
          </linearGradient>
          <linearGradient id="front" x1="0" x2=".9" y1=".1" y2=".5">
            <stop stopColor="#c8d2cd" />
            <stop offset=".62" stopColor="#9caea6" />
            <stop offset="1" stopColor="#7a8d85" />
          </linearGradient>
          <linearGradient id="bore" x1=".1" x2=".9" y1="0" y2=".8">
            <stop stopColor="#29322e" />
            <stop offset="1" stopColor="#bcc7c0" />
          </linearGradient>
          <filter id="shadow" x="-20%" y="-50%" width="140%" height="220%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>
        <polygon
          points={[point(0, 0, -15), point(190, 0, -15), point(190, 70, -15), point(0, 70, -15)].join(
            ' ',
          )}
          fill="#2d3c35"
          opacity=".17"
          filter="url(#shadow)"
        />
        <g stroke="#374440" strokeWidth="1.4" strokeLinejoin="round">
          <Block y={0} width={70} z={-12} height={12} />
          <Block y={22} width={26} z={0} height={5} />
          <Block y={26} width={18} z={5} height={7} />
          <Block y={23} width={24} z={12} height={7} />
          {[26, 44].map((y) => (
            <path
              key={y}
              strokeWidth="1"
              stroke="#647069"
              d={`M${point(0, y, 19)} L${point(190, y, 19)}`}
            />
          ))}
          {holes.map((x) => (
            <Bore key={x} x={x} scale={diameter / 12} />
          ))}
        </g>
        <g className="dimensions" fill="none" stroke="#5c6b7f" strokeWidth="1">
          <path d="M84 180V142M479 58V20M84 149 479 27M89 142l-10 14m405-136-10 14" />
          <path d="M74 220 42 232M184 283l-32 12M49 229l110 63M49 222v14m110 49v14" />
          <path d="M533 135l47 58h64M217 233l72 46h72" />
          <circle cx="533" cy="135" r="3.5" fill="#c2a676" stroke="#1a1a1a" />
          <circle cx="217" cy="233" r="3.5" fill="#c2a676" stroke="#1a1a1a" />
          <g fill="#35423f" stroke="none" fontSize="15" fontWeight="500" textAnchor="middle">
            <text x="275" y="78" transform="rotate(-17 275 78)">
              190 mm
            </text>
            <text x="96" y="272" transform="rotate(30 96 272)">
              70 mm
            </text>
            <text x="612" y="185">
              Ø {diameter}
            </text>
            <text x="326" y="271">
              {holes.length} holes
            </text>
          </g>
        </g>
      </svg>
      <span className="drawing-caption" aria-hidden="true">
        190 × 70 mm · {holes.length} holes · Ø {diameter} mm
      </span>
    </>
  );
}
