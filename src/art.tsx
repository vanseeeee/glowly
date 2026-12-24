import { useId } from "react";
export const shapes = [
  ["M12 19H68L58 94Q58 98 54 98H26Q22 98 22 94Z", 19, 98],
  ["M8 62Q8 56 15 56H65Q72 56 72 62V98Q72 106 64 106H16Q8 106 8 98Z", 56, 106],
  [
    "M15 49Q15 37 29 36H51Q65 37 65 49V99Q65 107 57 107H23Q15 107 15 99Z",
    36,
    107,
  ],
  [
    "M19 54Q19 45 32 41H48Q61 45 61 54V99Q61 107 53 107H27Q19 107 19 99Z",
    41,
    107,
  ],
  [
    "M22 49Q22 39 34 37H46Q58 39 58 49V100Q58 107 51 107H29Q22 107 22 100Z",
    37,
    107,
  ],
  [
    "M14 54Q14 39 28 34V27H52V34Q66 39 66 54V99Q66 107 58 107H22Q14 107 14 99Z",
    27,
    107,
  ],
  ["M9 24H71L69 61L71 106H9L11 61Z", 24, 106],
] as const;
const tones = [1, 2, 0, 2, 3, 1, 0];
export function Pack({
  pack = 2,
  level = 72,
  shade = tones[pack],
}: {
  pack?: number;
  level?: number;
  shade?: number;
}) {
  const uid = useId(),
    [path, top, base] = shapes[pack],
    light = "var(--bottle-fill)",
    strong = "var(--bottle-tone)";
  return (
    <svg viewBox="0 0 80 114" aria-hidden="true" className="pack" data-tone={shade}>
      <defs>
        <clipPath id={uid}>
          <path d={path} />
        </clipPath>
        <linearGradient id={uid + "g"}>
          <stop stopColor="#fff" stopOpacity=".6" />
          <stop offset=".25" stopColor="#fff" stopOpacity=".05" />
          <stop offset=".75" stopColor={strong} stopOpacity=".15" />
          <stop offset="1" stopColor={strong} stopOpacity=".6" />
        </linearGradient>
      </defs>
      <ellipse cx="40" cy="107" rx="33" ry="4" fill="var(--deep)" opacity=".14" />
      <g
        stroke="var(--bottle-line)"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill={light}
      >
        {pack === 0 && (
          <>
            <rect x="22" y="95" width="36" height="13" rx="4" />
            <rect x="11" y="14" width="58" height="6" rx="1" />
          </>
        )}
        {pack === 1 && <rect x="7" y="44" width="66" height="14" rx="5" />}
        {pack === 2 && (
          <>
            <path d="M36 28V12H15Q9 12 9 18H4Q3 6 16 6H49Q54 6 54 12H44V28Z" />
            <rect x="26" y="23" width="28" height="15" rx="3" />
          </>
        )}
        {pack === 3 && (
          <>
            <rect x="33" y="5" width="14" height="26" rx="7" />
            <rect x="26" y="23" width="28" height="20" rx="3" />
          </>
        )}
        {pack === 4 && (
          <>
            <rect x="30" y="12" width="20" height="22" rx="3" />
            <circle cx="35" cy="18" r="2" fill="#fff" />
            <rect x="25" y="28" width="30" height="11" rx="2" />
          </>
        )}
        {pack === 5 && <rect x="24" y="12" width="32" height="17" rx="4" />}
        <path d={path} fill="var(--bottle-glass)" />
        <g clipPath={"url(#" + uid + ")"} stroke="none">
          <rect
            className="liquid"
            width="80"
            height="120"
            y={base - ((base - top) * level) / 100}
            fill={light}
          />
          <rect width="80" height="110" fill={"url(#" + uid + "g)"} />
          <path
            d={
              "M" +
              (pack === 3 || pack === 4 ? 28 : 21) +
              " " +
              (top + 10) +
              "v20"
            }
            stroke="white"
            opacity=".75"
            strokeWidth="4"
          />
        </g>
        <path d={path} fill="none" />
        {pack === 6 && <path d="M10 31H70M10 99H70" strokeDasharray="2 3" />}
        <g
          transform={"translate(40 " + ((top + base) / 2 + 1) + ")"}
          stroke="none"
        >
          <ellipse rx="13" ry="15" fill="var(--bottle-label)" opacity=".96" />
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse
              key={a}
              transform={"rotate(" + a + ")"}
              cy="-5"
              rx="3.1"
              ry="4.6"
              fill={strong}
            />
          ))}
          <circle r="2.6" fill="#fff1cb" />
        </g>
      </g>
    </svg>
  );
}
export function Still() {
  return (
    <div className="still" aria-hidden="true">
      <svg viewBox="0 0 230 130">
        <path
          fill="var(--soft)"
          d="M27 86C-8 32 68 30 88 17C137-18 205 14 197 57C251 103 170 128 99 124Q24 124 27 86"
        />
        <g fill="var(--accent)">
          <path d="M33 31q2 11 10 12-9 2-10 12-2-10-10-12 9-2 10-12M181 11q2 10 9 11-7 1-9 11-1-10-9-11 8-2 9-11M197 50q1 7 6 8-5 1-6 8-1-7-6-8 5-1 6-8" />
          <path
            d="M48 106Q20 95 19 76Q40 76 48 106M41 110Q17 115 10 102Q24 95 41 110M175 110Q196 74 217 79Q211 100 175 110"
            opacity=".55"
          />
        </g>
      </svg>
      <Pack pack={0} shade={1} />
      <Pack pack={2} />
      <Pack pack={1} shade={2} />
    </div>
  );
}
export function Bloom() {
  return (
    <svg className="bloom" viewBox="0 0 48 48" aria-hidden="true">
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse
          key={a}
          transform={"rotate(" + a + " 24 24)"}
          cx="24"
          cy="14"
          rx="9"
          ry="12"
          fill="var(--accent)"
        />
      ))}
      <circle cx="24" cy="24" r="6" fill="#fff0c1" />
    </svg>
  );
}
