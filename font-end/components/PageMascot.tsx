"use client";
import { useId } from "react";

/** A small, decorative CCTV character for the JabTa Vision brand. */
export default function PageMascot() {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      className="page-mascot"
      viewBox="0 0 64 64"
      width="46"
      height="46"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-shell`} x1=".15" y1="0" x2=".75" y2="1">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#bcefd4" />
        </linearGradient>
        <linearGradient id={`${id}-hood`} x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="#f5fff8" />
          <stop offset="1" stopColor="#79cda8" />
        </linearGradient>
        <radialGradient id={`${id}-lens`} cx=".35" cy=".3" r=".8">
          <stop stopColor="#80e6d0" />
          <stop offset=".45" stopColor="#278c79" />
          <stop offset="1" stopColor="#123f37" />
        </radialGradient>
      </defs>
      <ellipse cx="31" cy="56" rx="18" ry="3" fill="#1c684b" opacity=".12" />
      <path
        d="M28 35v8a5 5 0 0 1-5 5h-5"
        fill="none"
        stroke="#24664e"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M28 36v7a5 5 0 0 1-5 5h-5"
        fill="none"
        stroke="#d7f8e4"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect
        x="10"
        y="42"
        width="9"
        height="12"
        rx="3"
        fill={`url(#${id}-shell)`}
        stroke="#4d9c79"
        strokeWidth="1.5"
      />
      <circle cx="14.5" cy="45.5" r="1" fill="#418a6b" />
      <circle cx="14.5" cy="50.5" r="1" fill="#418a6b" />
      <g className="page-mascot-head">
        <path
          d="M12 17q0-5 6-6l23-2 11 9-4 21-29 1q-7 0-7-6Z"
          fill={`url(#${id}-shell)`}
          stroke="#4d9c79"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="m10 16 4-8q1-2 4-2l29 1q4 0 6 4l3 6-15-2-27 4q-5 1-4-3Z"
          fill={`url(#${id}-hood)`}
          stroke="#4d9c79"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="m16 11 28-1"
          stroke="#fff"
          strokeWidth="2"
          strokeLinecap="round"
          opacity=".85"
        />
        <ellipse
          cx="46"
          cy="28"
          rx="12"
          ry="14"
          fill="#e9fff1"
          stroke="#448c6c"
          strokeWidth="1.5"
        />
        <ellipse cx="46" cy="27" rx="8.7" ry="10.2" fill="#164f3e" />
        <g className="page-mascot-eye">
          <ellipse cx="46" cy="27" rx="6.7" ry="8" fill={`url(#${id}-lens)`} />
          <ellipse cx="47" cy="28" rx="3.2" ry="4.2" fill="#102f2d" />
          <ellipse
            cx="43.8"
            cy="23"
            rx="2.1"
            ry="2.6"
            fill="#f4fff9"
            opacity=".95"
          />
          <circle cx="48.5" cy="30" r="1" fill="#a2ffe0" />
        </g>
        <path
          d="M42 38q4 3 8-1"
          stroke="#2e7959"
          strokeWidth="1.6"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="20" cy="29" r="2.1" fill="#2ba96d" />
        <circle cx="19.4" cy="28.4" r=".7" fill="#dbffe8" />
        <path
          d="M18 34h9"
          stroke="#74ad90"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
