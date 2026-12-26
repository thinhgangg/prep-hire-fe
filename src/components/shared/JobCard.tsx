import type { ReactNode } from "react";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { deduplicateJobSkills, getAvatarInitials } from "@/utils/scoreMeta";
import { getEmploymentTypeLabel, getJobLevelLabel } from "@/utils/uiLabels";

export type SharedJobCardProps = {
  title: string;
  company: string;
  location?: string | null;
  level?: string | null;
  employmentType?: string | null;
  skills?: string[];
  footer: ReactNode;
  selected?: boolean;
  onClick?: () => void;
};

export function JobCard({
  title,
  company,
  location,
  level,
  employmentType,
  skills = [],
  footer,
  selected = false,
  onClick,
}: SharedJobCardProps) {
  const cleanLocation = (location || "").trim();
  const cleanLevel = (level || "").trim();
  const cleanEmploymentType = (employmentType || "").trim();
  const dedupedSkills = deduplicateJobSkills(skills, cleanLocation, cleanLevel);
  const initials = getAvatarInitials(company || title, "JB");

  return (
    <Card
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`group flex flex-col justify-between rounded-2xl border bg-white p-5 transition-all ${
        selected
          ? "border-emerald-500 ring-1 ring-emerald-500/30"
          : "border-zinc-200 hover:border-zinc-300"
      } ${onClick ? "cursor-pointer hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/15" : ""}`}
    >
      <div>
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-xs font-semibold text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="m-0 line-clamp-2 text-[14px] font-semibold leading-snug text-zinc-950 transition-colors group-hover:text-emerald-700">
              {title}
            </h4>
            {company && (
              <p className="m-0 mt-1 truncate text-xs text-zinc-500">
                {company}
              </p>
            )}
          </div>
        </div>

        {(cleanLocation || cleanLevel || cleanEmploymentType) && (
          <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            {cleanLocation && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                <span>{cleanLocation}</span>
              </span>
            )}
            {cleanLevel && (
              <Badge
                variant="outline"
                className="whitespace-nowrap text-[11px]"
              >
                {getJobLevelLabel(cleanLevel)}
              </Badge>
            )}
            {cleanEmploymentType && (
              <Badge
                variant="secondary"
                className="whitespace-nowrap text-[11px] font-normal"
              >
                {getEmploymentTypeLabel(cleanEmploymentType)}
              </Badge>
            )}
          </div>
        )}

        {dedupedSkills.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {dedupedSkills.slice(0, 4).map((skill) => (
              <Badge
                key={skill}
                variant="secondary"
                className="text-[11px] font-normal"
              >
                {skill}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div
        onClick={(e) => {
          if (onClick) e.stopPropagation();
        }}
        className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3"
      >
        {footer}
      </div>
    </Card>
  );
}

