"use client";
import { BaseEdge, getBezierPath, Position, type EdgeProps, type Edge } from "@xyflow/react";
import { memo } from "react";

export type HoloEdgeData = { color: string; depth: number };
export type HoloFlowEdge = Edge<HoloEdgeData, "holo">;

function HoloEdgeImpl({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<HoloFlowEdge>) {
  const toLeft = sourcePosition === Position.Left;
  const sx = sourceX + (toLeft ? -10 : 10);
  const tx = targetX + (toLeft ? 2 : -2);
  const [path] = getBezierPath({ sourceX: sx, sourceY, targetX: tx, targetY, sourcePosition, targetPosition, curvature: 0.45 });
  const color = data?.color ?? "#5ad7ff";
  const w = data?.depth === 1 ? 2.6 : data?.depth === 2 ? 1.8 : 1.4;
  return (
    <>
      <path d={path} fill="none" stroke={color} strokeOpacity={0.12} strokeWidth={w * 4} />
      <BaseEdge id={id} path={path} style={{ stroke: color, strokeOpacity: data?.depth === 1 ? 0.95 : 0.75, strokeWidth: w }} />
      <circle cx={tx} cy={targetY} r={2.6} fill={color} />
    </>
  );
}

export default memo(HoloEdgeImpl);
