import React from "react";

type SkeletonProps = {
  width?: number | string;
  height?: number | string;
  radius?: "sm" | "md" | "lg" | "full";
  shimmer?: boolean;
} & React.HTMLAttributes<HTMLDivElement>;

const radiusClassMap: Record<NonNullable<SkeletonProps["radius"]>, string> = {
  sm: "skeleton--radius-sm",
  md: "skeleton--radius-md",
  lg: "skeleton--radius-lg",
  full: "skeleton--radius-full",
};

export const Skeleton: React.FC<SkeletonProps> = ({
  width,
  height,
  radius = "md",
  shimmer = true,
  className,
  style,
  ...rest
}) => {
  const inlineStyle: React.CSSProperties = {
    ...style,
  };

  if (width !== undefined) {
    inlineStyle.width = typeof width === "number" ? `${width}px` : width;
  }

  if (height !== undefined) {
    inlineStyle.height = typeof height === "number" ? `${height}px` : height;
  }

  const classes = ["skeleton", radiusClassMap[radius]];
  if (!shimmer) {
    classes.push("skeleton--static");
  }
  if (className) {
    classes.push(className);
  }

  return <div className={classes.join(" ")} style={inlineStyle} {...rest} />;
};

type SkeletonTextProps = {
  lines?: number;
  lineHeight?: number;
  width?: number | string;
  radius?: SkeletonProps["radius"];
  className?: string;
};

export const SkeletonText: React.FC<SkeletonTextProps> = ({
  lines = 1,
  lineHeight = 12,
  width = "100%",
  radius = "sm",
  className,
}) => (
  <div className={["skeleton-text", className].filter(Boolean).join(" ")}>
    {Array.from({ length: lines }).map((_, index) => (
      <Skeleton
        key={index}
        width={typeof width === "number" ? width : width}
        height={lineHeight}
        radius={radius}
        className="skeleton-text__line"
      />
    ))}
  </div>
);
