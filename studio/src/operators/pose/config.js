// pose/config.js: Poz operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Landmark indisleri MediaPipe PoseLandmarker şemasıdır (33 nokta). Filtre (1€) sağlayıcıdadır; burada yok.

export const poseConfig = {
  order: 50, // kütüphanede sıra (hand 40'tan sonra)

  // Eklem seçenekleri; index MediaPipe poz indisi (left/right öznenin kendi sol/sağı).
  joints: [
    { value: 'nose', label: 'Burun', index: 0 },
    { value: 'leftShoulder', label: 'Sol omuz', index: 11 },
    { value: 'rightShoulder', label: 'Sağ omuz', index: 12 },
    { value: 'leftElbow', label: 'Sol dirsek', index: 13 },
    { value: 'rightElbow', label: 'Sağ dirsek', index: 14 },
    { value: 'leftWrist', label: 'Sol bilek', index: 15 },
    { value: 'rightWrist', label: 'Sağ bilek', index: 16 },
    { value: 'leftHip', label: 'Sol kalça', index: 23 },
    { value: 'rightHip', label: 'Sağ kalça', index: 24 },
  ],
  defaults: { joint: 'nose', mirror: false },

  landmarks: 33,
  index: { leftShoulder: 11, rightShoulder: 12, leftWrist: 15, rightWrist: 16, leftHip: 23, rightHip: 24 },
  minVisibility: 0.5, // bunun altındaki eklem görünmez sayılır (present 0, ilgili çıkışlar NaN)
  aspect: 16 / 9, // x farkı bununla çarpılarak piksel oranına çevrilir (config.inputs.camera 1280×720)

  // spread: bilekler arası / omuz genişliği; 0 → 0, maxRatio ve üstü → 1 (kollar iki yana açık ≈ 4).
  spread: { maxRatio: 4 },
  // lean: omuz-kalça ekseninin dikeyden sapması, ±maxDeg → ±1. Pozitif: omuzlar kalçanın görüntü-sağında.
  lean: { maxDeg: 30 },
  minLength: 1e-4, // referans uzunluk bunun altındaysa (dejenere) spread/lean NaN
};
