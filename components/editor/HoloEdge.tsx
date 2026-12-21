"use client";
import { BaseEdge, getBezierPath, type EdgeProps, type Edge } from "@xyflow/react";
import { memo } from "react";

export type HoloEdgeData = { color: string; depth: number };
export type HoloFlowEdge = Edge<HoloEdgeData, "holo">;

function HoloEdgeImpl({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<HoloFlowEdge>) {
  const [path] = getBezierPath({ sourceX: sourceX + 10, sourceY, targetX: targetX - 2, targetY, sourcePosition, targetPosition, curvature: 0.45 });
  const color = data?.color ?? "#5ad7ff";
  const w = data?.depth === 1 ? 2.2 : 1.5;
  return (
    <>
      <path d={path} fill="none" stroke={color} strokeOpacity={0.14} strokeWidth={w * 5} style={{ filter: "blur(3px)" }} />
      <BaseEdge id={id} path={path} style={{ stroke: color, strokeOpacity: 0.85, strokeWidth: w }} />
      <circle cx={targetX - 2} cy={targetY} r={2.6} fill={color} />
    </>
  );
}

export default memo(HoloEdgeImpl);
