import assert from "node:assert/strict";
import { test } from "node:test";
import { entetePng, logoCompatiblePdfA } from "./identite";
import { cheminLogo, preparerLogo } from "./logo";

async function sharp() {
  return (await import("sharp")).default;
}

const svg = (l: number, h: number) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${l}" height="${h}"><circle cx="${l / 2}" cy="${h / 2}" r="${Math.min(l, h) / 3}" fill="#1e3a8a" fill-opacity="0.5"/></svg>`);

test("logo PNG transparent : aplati sur fond blanc, sans canal alpha, redimensionné", async () => {
  const s = await sharp();
  const source = await s(svg(3000, 600)).png().toBuffer();
  assert.equal(entetePng(source)?.transparence, true);
  const r = await preparerLogo(source);
  assert.ok(logoCompatiblePdfA(r.png));
  assert.deepEqual([r.largeur, r.hauteur], [1000, 200]);
  const meta = await s(r.png).metadata();
  assert.equal(meta.hasAlpha, false);
  assert.equal(meta.channels, 3);
  assert.equal(meta.space, "srgb");
  // Coin transparent devenu blanc
  const { data } = await s(r.png).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([...data], [255, 255, 255]);
});

test("logo JPEG : métadonnées EXIF supprimées, converti en PNG", async () => {
  const s = await sharp();
  const source = await s(svg(400, 200)).flatten({ background: "#ffffff" }).jpeg().withMetadata({ exif: { IFD0: { Artist: "Secret GPS" } } }).toBuffer();
  assert.ok((await s(source).metadata()).exif);
  const r = await preparerLogo(source);
  assert.equal(r.png.includes(Buffer.from("Secret GPS")), false);
  const meta = await s(r.png).metadata();
  assert.equal(meta.format, "png");
  assert.equal(meta.exif, undefined);
  assert.equal(meta.icc, undefined);
});

test("logo refusé : faux PNG, format non admis, image démesurée ou minuscule, fichier trop lourd", async () => {
  const s = await sharp();
  await assert.rejects(preparerLogo(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")), /PNG et JPEG/);
  await assert.rejects(preparerLogo(await s(svg(100, 100)).webp().toBuffer()), /PNG et JPEG/);
  await assert.rejects(preparerLogo(await s(svg(100, 100)).gif().toBuffer()), /PNG et JPEG/);
  // Signature PNG suivie de données invalides
  await assert.rejects(preparerLogo(Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("pas une image")])), /illisible/);
  await assert.rejects(preparerLogo(await s({ create: { width: 6000, height: 100, channels: 3, background: "#000000" } }).png().toBuffer()), /5000/);
  await assert.rejects(preparerLogo(await s({ create: { width: 10, height: 10, channels: 3, background: "#000000" } }).png().toBuffer()), /trop petite/);
  await assert.rejects(preparerLogo(Buffer.alloc(0)), /vide/);
  await assert.rejects(preparerLogo(Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(2 * 1024 * 1024)])), /2 Mo/);
  assert.match(cheminLogo("0b1e2f3a-0000-4000-8000-000000000001"), /^0b1e2f3a-0000-4000-8000-000000000001\/logo-[0-9a-f-]{36}\.png$/);
});
