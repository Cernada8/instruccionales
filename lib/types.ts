export type CategoryId = "guardia" | "pasajes" | "derribos";

export type NodeTag = "none" | "paso" | "clave" | "error" | "contra";

export interface VideoLink {
  id: string;
  url: string;
  label: string;
  /** segundos desde el inicio del vídeo */
  start: number;
}

export interface TreeNode {
  id: string;
  parentId: string | null;
  title: string;
  notes: string;
  tag: NodeTag;
  videos: VideoLink[];
  collapsed?: boolean;
}

export interface Schema {
  id: string;
  category: CategoryId;
  title: string;
  description: string;
  nodes: TreeNode[];
  created_at: string;
  updated_at: string;
}

export type SchemaSummary = Omit<Schema, "nodes"> & { nodeCount: number; videoCount: number };
