import type { CourtType } from '../types';

interface TennisCourtSvgProps {
  courtType?: CourtType;
  isDarkMode?: boolean;
  className?: string;
}

/**
 * Regulation ITF / USTA Horizontal Mini Tennis Court Vector
 *
 * Exact scale: 4 SVG units = 1 foot
 * - Total court length: 78 ft (312 units), half-court: 39 ft (156 units)
 * - Doubles width: 36 ft (144 units)
 * - Singles width: 27 ft (108 units), alleys: 4.5 ft (18 units) each side
 * - Service lines: 21 ft (84 units) from net, strictly between singles sidelines
 * - Center service line: strictly between service lines through the net
 * - Net posts: 3 ft (12 units) outside doubles sidelines; singles sticks when Singles
 */
export function TennisCourtSvg({
  courtType = 'Doubles',
  isDarkMode = false,
  className = ''
}: TennisCourtSvgProps) {
  const isSingles = courtType === 'Singles';

  const palette = isDarkMode
    ? {
        apronFill: '#0B1E30',
        courtFill: '#164980',
        alleyDimFill: 'rgba(7, 17, 32, 0.42)',
        lineStroke: 'rgba(255, 255, 255, 0.88)',
        netStroke: '#D9F99D',
        postFill: '#E2E8F0'
      }
    : {
        apronFill: '#1D5E49',
        courtFill: '#2368B5',
        alleyDimFill: 'rgba(12, 34, 64, 0.34)',
        lineStroke: 'rgba(255, 255, 255, 0.95)',
        netStroke: '#FFFFFF',
        postFill: '#FFFFFF'
      };

  const baseLineWidth = 4.5;
  const lineWidth = 3.2;
  const netWidth = 3.8;
  const postRadius = 4.2;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 392 208"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={{ backgroundColor: palette.apronFill }}
      fill="none"
    >
      <g transform="translate(392, 0) rotate(90)">
        {/* Outer Run-Off Apron */}
        <rect x="0" y="0" width="208" height="392" fill={palette.apronFill} />

        {/* Playing Surface (36ft x 78ft) */}
        <rect x="32" y="40" width="144" height="312" fill={palette.courtFill} />

        {/* Dim Doubles Alleys for Singles matches so active 27ft court reads immediately */}
        {isSingles && (
          <>
            <rect x="32" y="40" width="18" height="312" fill={palette.alleyDimFill} />
            <rect x="158" y="40" width="18" height="312" fill={palette.alleyDimFill} />
          </>
        )}

        {/* Doubles Outer Sidelines */}
        <line x1="32" y1="40" x2="32" y2="352" stroke={palette.lineStroke} strokeWidth={lineWidth} />
        <line x1="176" y1="40" x2="176" y2="352" stroke={palette.lineStroke} strokeWidth={lineWidth} />

        {/* Baselines (ITF Rule 1: slightly wider than sidelines) */}
        <line
          x1="31"
          y1="40"
          x2="177"
          y2="40"
          stroke={palette.lineStroke}
          strokeWidth={baseLineWidth}
          strokeLinecap="square"
        />
        <line
          x1="31"
          y1="352"
          x2="177"
          y2="352"
          stroke={palette.lineStroke}
          strokeWidth={baseLineWidth}
          strokeLinecap="square"
        />

        {/* Singles Sidelines (4.5 ft inside doubles sidelines) */}
        <line x1="50" y1="40" x2="50" y2="352" stroke={palette.lineStroke} strokeWidth={lineWidth} />
        <line x1="158" y1="40" x2="158" y2="352" stroke={palette.lineStroke} strokeWidth={lineWidth} />

        {/* Service Lines (21 ft from net, strictly between singles sidelines) */}
        <line x1="50" y1="112" x2="158" y2="112" stroke={palette.lineStroke} strokeWidth={lineWidth} />
        <line x1="50" y1="280" x2="158" y2="280" stroke={palette.lineStroke} strokeWidth={lineWidth} />

        {/* Center Service Line */}
        <line x1="104" y1="112" x2="104" y2="280" stroke={palette.lineStroke} strokeWidth={lineWidth} />

        {/* Baseline Center Marks */}
        <line x1="104" y1="40" x2="104" y2="48" stroke={palette.lineStroke} strokeWidth={lineWidth} />
        <line x1="104" y1="352" x2="104" y2="344" stroke={palette.lineStroke} strokeWidth={lineWidth} />

        {/* Net Tape */}
        <line x1="20" y1="196" x2="188" y2="196" stroke={palette.netStroke} strokeWidth={netWidth} />

        {/* Net Posts */}
        <circle cx="20" cy="196" r={postRadius} fill={palette.postFill} />
        <circle cx="188" cy="196" r={postRadius} fill={palette.postFill} />

        {/* Singles Sticks when Singles match */}
        {isSingles && (
          <>
            <circle cx="38" cy="196" r={postRadius * 0.72} fill={palette.postFill} opacity="0.85" />
            <circle cx="170" cy="196" r={postRadius * 0.72} fill={palette.postFill} opacity="0.85" />
          </>
        )}
      </g>
    </svg>
  );
}
