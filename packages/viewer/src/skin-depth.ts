import { DoubleSide, Ray } from 'three';
import type { BufferGeometry, Vector3 } from 'three';
import type { MeshBVH } from 'three-mesh-bvh';

const ray = new Ray();

/** A BVH da pele, criada em skin-model.ts. */
const bvhOf = (geometry: BufferGeometry): MeshBVH | undefined =>
  geometry.boundsTree as MeshBVH | undefined;

/**
 * O meio do corpo na frente da câmera: o ponto a meio caminho entre onde a linha de visão entra
 * na pele e onde sai dela. Girar em volta dele mantém na tela o que se está olhando. `null` se a
 * linha não toca a pele.
 */
export function middleAhead(
  geometry: BufferGeometry,
  origin: Vector3,
  direction: Vector3,
): Vector3 | null {
  ray.set(origin, direction);
  const hits = bvhOf(geometry)?.raycast(ray, DoubleSide) ?? [];
  hits.sort((a, b) => a.distance - b.distance);
  const entry = hits[0];
  if (!entry) return null;
  const leaves = hits.find(({ face }) => face && face.normal.dot(direction) > 0);
  // Pelo corte de uma peça a linha pode entrar sem sair: ficamos com o ponto de entrada.
  const depth = leaves ? (entry.distance + leaves.distance) / 2 : entry.distance;
  return origin.clone().addScaledVector(direction, depth);
}

/**
 * Distância de um ponto dentro do corpo até sair da pele numa direção; 0 se o ponto está fora.
 * Serve para a câmera não entrar no corpo ao aproximar ou girar.
 */
export function depthToSkin(geometry: BufferGeometry, from: Vector3, direction: Vector3): number {
  ray.set(from, direction);
  const hit = bvhOf(geometry)?.raycastFirst(ray, DoubleSide);
  return hit?.face && hit.face.normal.dot(direction) > 0 ? hit.distance : 0;
}
