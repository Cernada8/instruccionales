export type CategoryId = "guardia" | "pasajes" | "derribos";

export type NodeTag = "none" | "paso" | "clave" | "error" | "contra";

export interface VideoLink {
  id: string;
  url: string;
  label: string;
  /** segundos desde el inicio del vídeo */
  start: number;
  /** segundo en el que acaba el clip; con él se puede repetir en bucle */
  end?: number;
}

/** Conexión con otra técnica, del mismo esquema o de otro ("si defiende, sigo por aquí"). */
export interface NodeLink {
  schemaId: string;
  nodeId: string;
  title: string;
}

export interface TreeNode {
  id: string;
  parentId: string | null;
  title: string;
  notes: string;
  tag: NodeTag;
  videos: VideoLink[];
  links?: NodeLink[];
  collapsed?: boolean;
  /** solo en las ramas principales: lado del mapa y color, para que no cambien solos */
  side?: "l" | "r";
  color?: number;
}

export interface Schema {
  id: string;
  category: CategoryId;
  title: string;
  description: string;
  nodes: TreeNode[];
  created_at: string;
  updated_at: string;
  version: number;
  share_token: string | null;
  deleted_at: string | null;
}

/** Lo que edita el usuario; el resto lo pone la base de datos. */
export type SchemaDoc = Pick<Schema, "title" | "description" | "nodes">;

export interface SharedSchema extends SchemaDoc {
  category: CategoryId;
  updated_at: string;
}

export interface SchemaVersion {
  id: number;
  title: string;
  node_count: number;
  edited_at: string;
}

export interface Review {
  schema_id: string;
  node_id: string;
  stage: number;
  reps: number;
  lapses: number;
  due_at: string;
  last_at: string;
}
