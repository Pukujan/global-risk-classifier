import { MathUtils, Quaternion, Vector3, type Camera, type Group } from "three";
import type { Manipulation } from "./targets.js";

export const benchHeight = 1.51;

// Move in the current camera plane, even when the researcher circles the bench.
// Depth follows the camera ray so pulling closer never steers the object sideways.
export function moveProjection(
  pivot: Group,
  camera: Camera,
  viewport: Pick<DOMRect, "width" | "height">,
  delta: Manipulation,
) {
  const { dx, dy, depth, angle, scale, hands } = delta;
  const { width, height } = viewport;
  if (
    !width ||
    !height ||
    ![dx, dy, depth, angle, scale].every(Number.isFinite)
  )
    return;

  camera.updateWorldMatrix(true, false);
  const eye = camera.getWorldPosition(new Vector3());
  const center = pivot.getWorldPosition(new Vector3());
  const projected = center.project(camera);
  projected.x = MathUtils.clamp(projected.x + (2 * dx) / width, -0.88, 0.88);
  projected.y = MathUtils.clamp(projected.y - (2 * dy) / height, -0.78, 0.78);
  center.unproject(camera).sub(eye);
  const distance =
    center.length() * Math.exp(-MathUtils.clamp(depth, -0.12, 0.12));
  center.setLength(MathUtils.clamp(distance, 2, 8)).add(eye);

  // The stage can tilt independently of the camera.
  pivot.parent?.worldToLocal(center);
  pivot.position.set(
    MathUtils.clamp(center.x, -3.2, 3.2),
    MathUtils.clamp(center.y, 0.8, 3.7),
    MathUtils.clamp(center.z, -2.4, 2.4),
  );
  if (hands === 2) {
    pivot.scale.setScalar(MathUtils.clamp(pivot.scale.x * scale, 0.45, 1.85));
    const axis = camera.getWorldDirection(new Vector3());
    if (pivot.parent)
      axis.transformDirection(pivot.parent.matrixWorld.clone().invert());
    pivot.quaternion.premultiply(
      new Quaternion().setFromAxisAngle(axis, angle),
    );
  }
}
