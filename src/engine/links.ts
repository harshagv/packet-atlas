import type { Cursor, Scene, View } from './types';

/** The address of one step, for example `a1.packet.works.switch`. */
export function stepHash(scene: Scene, cursor: Cursor): string {
  const view = scene.views.find((v) => v.id === cursor.view);
  const step = view?.tracks.find((t) => t.id === cursor.track)?.steps[cursor.index];
  return [scene.id.toLowerCase(), cursor.view, cursor.track, step?.id ?? ''].join('.');
}

/** Reads a step address. Returns null when it belongs to another scene. */
export function parseStepHash(scene: Scene, hash: string): Cursor | null {
  const [id, viewId, trackId, stepId] = decodeURIComponent(hash.replace(/^#/, '')).split('.');
  if (id !== scene.id.toLowerCase()) return null;
  const view = scene.views.find((v) => v.id === viewId);
  const track = view?.tracks.find((t) => t.id === trackId);
  const index = track?.steps.findIndex((s) => s.id === stepId) ?? -1;
  if (!view || !track || index < 0) return null;
  return { view: view.id, track: track.id, index };
}

export function findView(scene: Scene, id: string): View {
  return scene.views.find((v) => v.id === id) ?? scene.views[0];
}

export function findTrack(view: View, id: string): View['tracks'][number] {
  return view.tracks.find((t) => t.id === id) ?? view.tracks[0];
}

export const firstCursor = (scene: Scene): Cursor => ({
  view: scene.views[0].id,
  track: scene.views[0].tracks[0].id,
  index: 0,
});
