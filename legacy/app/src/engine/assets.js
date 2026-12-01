// assets.js — platformun ortak varlık yükleyicileri. Hepsi app/public altından, çevrimdışı.

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const PERLIN_URL = './textures/perlin.webp';

/** Veri texture'ı (renk uzayı yok, lineer filtre, mipmap yok). repeat: tekrar eden sarma. */
export async function loadTexture(url, repeat = false) {
  const tex = await new THREE.TextureLoader().loadAsync(url);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  return tex;
}

export function loadGLTF(url) {
  return new GLTFLoader().loadAsync(url);
}

/** perlin.webp'yi CPU'ya alır (R kanalı, 0..1). GPU'daki texture() örneklemesiyle eşleşen CPU kopyaları için. */
export async function loadPerlinCPU(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const out = new Float32Array(c.width * c.height);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] / 255;
  return { data: out, width: c.width, height: c.height };
}
