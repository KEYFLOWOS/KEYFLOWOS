"use client";

import React from "react";
import { Plus } from "lucide-react";

interface PageHeaderProps {
  icon: React.ElementType;
  title: string;
  subtitle?: React.ReactNode;
  actionLabel?: string;
  actionIcon?: React.ElementType;
  onAction?: () => void;
  rightSlot?: React.ReactNode;
  titleExtra?: React.ReactNode;
  actionDataAttr?: string;
  breadcrumbs?: React.ReactNode;
  iconColor?: string;
}

export function PageHeader({
  icon: Icon,
  title,
  subtitle,
  actionLabel,
  actionIcon: ActionIcon = Plus,
  onAction,
  rightSlot,
  titleExtra,
  actionDataAttr,
  breadcrumbs,
  iconColor,
}: PageHeaderProps) {
  const color = iconColor ?? "hsl(var(--kf-accent1))";
  const bgColor = `color-mix(in srgb, ${color} 10%, transparent)`;

  return (
    <div className="mb-6 pb-4 border-b border-border/50 dark:border-white/[0.07]">
      {breadcrumbs && <div className="mb-3">{breadcrumbs}</div>}

      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        {/* Left: icon + title + subtitle */}
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div
            className="w-10 h-10 rounded-2xl border border-border/60 dark:border-white/[0.09] dark:bg-white/[0.03] flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm"
            style={{ background: bgColor }}
          >
            <Icon className="w-[18px] h-[18px]" style={{ color }} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold tracking-[-0.025em] text-foreground truncate">{title}</h1>
              {titleExtra}
            </div>
            {subtitle && (
              <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed max-w-2xl">{subtitle}</p>
            )}
          </div>
        </div>

        {/* Right: actions */}
        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
          {rightSlot}
          {actionLabel && onAction && (
            <button
              onClick={onAction}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white hover:brightness-110 transition-all shadow-[0_0_24px_-6px_rgba(249,115,22,0.55)] active:scale-[0.98]"
              {...(actionDataAttr ? { "data-walkthrough": actionDataAttr } : {})}
            >
              <ActionIcon className="w-3.5 h-3.5" />
              {actionLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
