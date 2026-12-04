// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Comments (LW-FR-REV-001): stored in a separate file beside the model,
 * versioned in git. Each comment links to an element, relation or view and
 * records author, text and time. Deleting a comment does not touch the model.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { modelFilePath } from './paths.js';

export type Comment = {
  id: string;
  targetType: 'element' | 'relation' | 'view';
  targetId: string;
  author: string;
  text: string;
  time: string;
};

function commentsPath(archjsonDir: string, modelId: string): string | null {
  const modelPath = modelFilePath(archjsonDir, modelId);
  if (!modelPath) return null;
  return join(archjsonDir, '.comments', `${modelId}.json`);
}

export async function listComments(archjsonDir: string, modelId: string): Promise<Comment[]> {
  const path = commentsPath(archjsonDir, modelId);
  if (!path) return [];
  try {
    const raw = await readFile(path, 'utf8');
    return JSON.parse(raw) as Comment[];
  } catch {
    return [];
  }
}

export async function addComment(
  archjsonDir: string,
  modelId: string,
  targetType: Comment['targetType'],
  targetId: string,
  author: string,
  text: string,
): Promise<Comment> {
  const path = commentsPath(archjsonDir, modelId);
  if (!path) throw new Error(`Invalid model id: ${modelId}`);
  const existing = await listComments(archjsonDir, modelId);
  const comment: Comment = {
    id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    targetType,
    targetId,
    author,
    text,
    time: new Date().toISOString(),
  };
  existing.push(comment);
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, JSON.stringify(existing, null, 2) + '\n', 'utf8');
  return comment;
}

export async function deleteComment(
  archjsonDir: string,
  modelId: string,
  commentId: string,
): Promise<boolean> {
  const path = commentsPath(archjsonDir, modelId);
  if (!path) return false;
  const existing = await listComments(archjsonDir, modelId);
  const next = existing.filter((c) => c.id !== commentId);
  if (next.length === existing.length) return false;
  await writeFile(path, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return true;
}
