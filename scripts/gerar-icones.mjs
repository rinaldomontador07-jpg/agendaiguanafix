// Gera os ícones PNG do app (calendário branco sobre fundo verde-azulado)
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const crcTabela = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTabela[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const bloco = (tipo, dados) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(dados.length);
  const td = Buffer.concat([Buffer.from(tipo), dados]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const FUNDO = hex("#0f766e"), BRANCO = hex("#ffffff"), TOPO = hex("#134e4a"),
      CEL = hex("#99f6e4"), DESTAQUE = hex("#f59e0b");

function gerar(t, arquivo) {
  const px = (x, y) => {
    const u = x / t, v = y / t;
    const dentro = (x0, y0, x1, y1, r = 0) => {
      if (u < x0 || u > x1 || v < y0 || v > y1) return false;
      const cx = Math.min(Math.max(u, x0 + r), x1 - r), cy = Math.min(Math.max(v, y0 + r), y1 - r);
      return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
    };
    // argolas
    if (dentro(0.33, 0.17, 0.39, 0.30, 0.02) || dentro(0.61, 0.17, 0.67, 0.30, 0.02)) return TOPO;
    if (!dentro(0.2, 0.22, 0.8, 0.8, 0.06)) return FUNDO;
    if (v < 0.36) return TOPO;
    // grade 3x2
    const cols = [0.27, 0.45, 0.63], linhas = [0.44, 0.61], w = 0.12, h = 0.11;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++)
      if (dentro(cols[i], linhas[j], cols[i] + w, linhas[j] + h, 0.015)) return i === 1 && j === 0 ? DESTAQUE : CEL;
    return BRANCO;
  };
  const raw = Buffer.alloc((t * 3 + 1) * t);
  for (let y = 0; y < t; y++) {
    raw[y * (t * 3 + 1)] = 0;
    for (let x = 0; x < t; x++) {
      const [r, g, b] = px(x + 0.5, y + 0.5);
      const o = y * (t * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(t, 0); ihdr.writeUInt32BE(t, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco("IHDR", ihdr), bloco("IDAT", deflateSync(raw)), bloco("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(arquivo, png);
  console.log("gerado", arquivo);
}

gerar(192, "public/icon-192.png");
gerar(512, "public/icon-512.png");
gerar(180, "public/apple-touch-icon.png");
