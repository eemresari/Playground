// core/assets: varlık çekirdeği (ADR-0020 §1, §6, §11). SAF: three, DOM, platform/, ui/, node:* yok.
// İçerik imzası, kimlik/ad doğrulaması, tür sınırları, Türkçe ret iletileri. Depo ve yükleyiciler başka katmanda
// (platform/ ve electron/lib/assets.js depo; core/render/assets.js yükleyiciler).
export { sniff, looksLikeJson, toBytes } from './sniff.js';
export {
  AssetError,
  checkId,
  sanitizeName,
  codePointLength,
  limitFor,
  formatBytes,
  assetError,
  checkKind,
  checkSize,
} from './validate.js';
