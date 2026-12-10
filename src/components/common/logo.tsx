/**
 * soli-lume (剧枢) · 统一品牌识别视觉组件
 * - 电影级琥珀黑金美学体系
 * - 结合戏剧透镜 (Drama Lens)、时间轴中枢 (Timeline Axis) 与高能 Play 核心棱镜
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import React from "react";

export interface SoliLumeLogoProps {
  /** 呈现形态：mark (纯徽标), horizontal (横向全称), icon (极简图标) */
  variant?: "mark" | "horizontal" | "icon";
  /** 尺寸大小 (像素宽度或高度比例) */
  size?: number;
  /** 附加 className */
  className?: string;
  /** 是否展示右上角多模态 AI 炫光 */
  showFlare?: boolean;
}

export const SoliLumeLogo: React.FC<SoliLumeLogoProps> = ({
  variant = "mark",
  size = 32,
  className = "",
  showFlare = true,
}) => {
  if (variant === "horizontal") {
    return (
      <svg
        width={size * 4}
        height={size}
        viewBox="0 0 720 180"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`select-none ${className}`}
        aria-label="soli-lume 剧枢 Logo"
      >
        <defs>
          <linearGradient id="hzGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFF9C4" />
            <stop offset="30%" stopColor="#FDE047" />
            <stop offset="70%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>

          <linearGradient id="hzTextGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="50%" stopColor="#FEF08A" />
            <stop offset="85%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>

          <linearGradient id="hzAurora" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>

          <filter id="hzSoftGlow">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* 左侧徽标微缩 (soli-lume 光学光圈 + 聚光棱镜) */}
        <g transform="translate(20, 20) scale(0.2734375)">
          <rect width="512" height="512" rx="116" ry="116" fill="#0E1018" />
          <rect
            x="4"
            y="4"
            width="504"
            height="504"
            rx="112"
            ry="112"
            fill="none"
            stroke="url(#hzGoldGrad)"
            strokeWidth="3"
            opacity="0.45"
          />
          <circle
            cx="256"
            cy="256"
            r="176"
            fill="none"
            stroke="#FDE047"
            strokeWidth="2.5"
            strokeDasharray="4 14"
            opacity="0.24"
          />
          <circle
            cx="256"
            cy="256"
            r="144"
            fill="none"
            stroke="url(#hzGoldGrad)"
            strokeWidth="14"
            opacity="0.92"
          />
          <path d="M 206 168 L 352 256 L 206 256 Z" fill="#FFFFFF" />
          <path d="M 206 256 L 352 256 L 206 344 Z" fill="#D97706" />
          <path d="M 188 184 L 206 168 L 206 344 L 188 328 Z" fill="url(#hzGoldGrad)" opacity="0.92" />
          <circle cx="352" cy="256" r="6" fill="#FFFFFF" />
        </g>

        {/* 右侧文本 */}
        <g transform="translate(184, 40)">
          <text
            x="0"
            y="56"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="54"
            fontWeight="900"
            letterSpacing="-0.8"
            fill="url(#hzTextGrad)"
            filter="url(#hzSoftGlow)"
          >
            soli-lume
          </text>
          <g transform="translate(276, 14)">
            <rect
              x="0"
              y="0"
              width="76"
              height="34"
              rx="10"
              fill="#F59E0B"
              fillOpacity="0.12"
              stroke="url(#hzGoldGrad)"
              strokeWidth="1.2"
            />
            <text
              x="38"
              y="24"
              fontFamily="sans-serif"
              fontSize="19"
              fontWeight="800"
              fill="#FDE047"
              textAnchor="middle"
            >
              剧枢
            </text>
          </g>
          <line
            x1="0"
            y1="74"
            x2="480"
            y2="74"
            stroke="url(#hzAurora)"
            strokeWidth="1.2"
            opacity="0.6"
          />
          <text
            x="2"
            y="98"
            fontFamily="sans-serif"
            fontSize="15"
            fontWeight="500"
            letterSpacing="0.6"
            fill="#94A3B8"
          >
            电影级多智能体影视叙事与智能解说平台 · 100% 本地优先
          </text>
        </g>
      </svg>
    );
  }

  // 纯徽标形态 (mark & icon)
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`select-none ${className}`}
      aria-label="soli-lume Emblem"
    >
      <defs>
        <radialGradient
          id={`bgGlow-${size}`}
          cx="50%"
          cy="40%"
          r="65%"
          fx="45%"
          fy="30%"
        >
          <stop offset="0%" stopColor="#1B1E2E" />
          <stop offset="55%" stopColor="#0F111A" />
          <stop offset="100%" stopColor="#08090E" />
        </radialGradient>

        <linearGradient id={`goldBeam-${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF9C4" />
          <stop offset="25%" stopColor="#FDE047" />
          <stop offset="65%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>

        <linearGradient id={`goldSec-${size}`} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#D97706" />
          <stop offset="50%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#FEF08A" />
        </linearGradient>

        <linearGradient id={`prismLight-${size}`} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="30%" stopColor="#FFFBEB" />
          <stop offset="70%" stopColor="#F5C842" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>

        <linearGradient id={`aiAurora-${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>

        <filter id={`cineGlow-${size}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="8" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* 圆角黑曜石底板 */}
      <rect width="512" height="512" rx="112" ry="112" fill={`url(#bgGlow-${size})`} />
      <rect
        x="3"
        y="3"
        width="506"
        height="506"
        rx="110"
        ry="110"
        fill="none"
        stroke={`url(#goldBeam-${size})`}
        strokeWidth="2.5"
        opacity="0.38"
      />

      {/* 刻度背景盘 */}
      <circle
        cx="256"
        cy="256"
        r="176"
        fill="none"
        stroke="#FDE047"
        strokeWidth="2"
        strokeDasharray="4 14"
        opacity="0.24"
      />

      {/* soli-lume 图腾核心：光学光圈环 + 聚光棱镜 */}
      <g filter={`url(#cineGlow-${size})`}>
        <circle
          cx="256"
          cy="256"
          r="144"
          fill="none"
          stroke={`url(#goldBeam-${size})`}
          strokeWidth="14"
          opacity="0.92"
        />

        <path
          d="M 154 154 A 144 144 0 0 1 358 154"
          fill="none"
          stroke={`url(#aiAurora-${size})`}
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.78"
        />

        {/* 核心 Play 聚光棱镜 */}
        <path d="M 206 168 L 352 256 L 206 256 Z" fill={`url(#prismLight-${size})`} />
        <path d="M 206 256 L 352 256 L 206 344 Z" fill="#92400E" />
        <path
          d="M 188 184 L 206 168 L 206 344 L 188 328 Z"
          fill={`url(#goldBeam-${size})`}
          opacity="0.92"
        />
        <circle cx="352" cy="256" r="5.5" fill="#FFFFFF" />
      </g>

      {/* 右上角 AI 宽荧幕炫光 */}
      {showFlare && (
        <g transform="translate(382, 128)">
          <ellipse cx="0" cy="0" rx="36" ry="2.5" fill="#38BDF8" opacity="0.9" />
          <path
            d="M 0 -22 Q 0 -5 18 0 Q 0 5 0 22 Q 0 5 -18 0 Q 0 -5 0 -22 Z"
            fill={`url(#goldBeam-${size})`}
          />
          <circle cx="0" cy="0" r="3.5" fill="#FFFFFF" />
        </g>
      )}
    </svg>
  );
};
