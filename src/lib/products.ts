import { z } from "zod";
import { prisma } from "./db";
import { audit } from "./audit";
import { requirePermission, WorkflowError, type SessionUser } from "./rbac";
import { validateAffiliateUrl } from "./links";

const optionalNumber = z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), z.number().nonnegative().nullable());

export const productSchema = z.object({
  name: z.string().trim().min(2, "Nama produk wajib").max(200),
  description: z.string().trim().min(5, "Penerangan wajib").max(5000),
  targetAudience: z.string().trim().min(2, "Sasaran pelanggan wajib").max(500),
  customerProblem: z.string().trim().min(5, "Nyatakan masalah harian pelanggan yang produk ini selesaikan").max(500),
  countries: z.string().trim().min(2).max(100).default("MY"),
  languages: z.string().trim().min(2).max(50).default("ms,en"),
  price: optionalNumber, // dalam RM
  currency: z.string().trim().length(3).default("MYR"),
  commissionRate: optionalNumber.refine((v) => v === null || v <= 100, "Kadar komisen mesti 0–100%"),
  programId: z.string().trim().optional().transform((v) => v || null),
  active: z.boolean().default(true),
});

export async function saveProduct(user: SessionUser, input: unknown, id?: string) {
  requirePermission(user, "manageProducts");
  const d = productSchema.parse(input);
  const data = {
    name: d.name, description: d.description, targetAudience: d.targetAudience, customerProblem: d.customerProblem, countries: d.countries.toUpperCase(),
    languages: d.languages.toLowerCase(), priceCents: d.price === null ? null : Math.round(d.price * 100), currency: d.currency.toUpperCase(),
    commissionRate: d.commissionRate, programId: d.programId, active: d.active,
  };
  const p = id ? await prisma.product.update({ where: { id }, data }) : await prisma.product.create({ data });
  await audit({ id: user.id, name: user.name }, id ? "product.update" : "product.create", "Product", p.id, { name: p.name, active: p.active });
  return p;
}

export const linkSchema = z.object({
  url: z.string().trim().min(8),
  programId: z.string().trim().optional().transform((v) => v || null),
  expiresAt: z.preprocess((v) => (v ? new Date(String(v)) : null), z.date().nullable()),
});

export async function addLink(user: SessionUser, productId: string, input: unknown) {
  requirePermission(user, "manageProducts");
  const d = linkSchema.parse(input);
  const v = validateAffiliateUrl(d.url);
  if (!v.ok) throw new WorkflowError(v.error);
  // URL disimpan TEPAT seperti dimasukkan supaya parameter tracking kekal
  const l = await prisma.affiliateLink.create({ data: { productId, url: v.url, programId: d.programId, expiresAt: d.expiresAt } });
  await audit({ id: user.id, name: user.name }, "link.create", "AffiliateLink", l.id, { productId, url: l.url });
  return l;
}

export async function removeLink(user: SessionUser, linkId: string) {
  requirePermission(user, "manageProducts");
  const l = await prisma.affiliateLink.delete({ where: { id: linkId } });
  await audit({ id: user.id, name: user.name }, "link.delete", "AffiliateLink", linkId, { url: l.url });
}

export const claimSchema = z.object({
  text: z.string().trim().min(3, "Teks dakwaan wajib").max(500),
  sourceUrl: z.string().trim().url("Sumber bukti mesti URL yang boleh disemak"),
  sourceNote: z.string().trim().max(1000).default(""),
});

export async function addClaim(user: SessionUser, productId: string, input: unknown) {
  requirePermission(user, "manageProducts");
  const d = claimSchema.parse(input);
  const c = await prisma.productClaim.create({ data: { productId, ...d } });
  await audit({ id: user.id, name: user.name }, "claim.create", "ProductClaim", c.id, { productId, text: c.text, sourceUrl: c.sourceUrl });
  return c;
}

export async function verifyClaim(user: SessionUser, claimId: string) {
  requirePermission(user, "reviewContent");
  const c = await prisma.productClaim.update({ where: { id: claimId }, data: { verifiedAt: new Date() } });
  await audit({ id: user.id, name: user.name }, "claim.verify", "ProductClaim", c.id, { text: c.text });
}

export async function removeClaim(user: SessionUser, claimId: string) {
  requirePermission(user, "manageProducts");
  const c = await prisma.productClaim.delete({ where: { id: claimId } });
  await audit({ id: user.id, name: user.name }, "claim.delete", "ProductClaim", claimId, { text: c.text });
}

export const programSchema = z.object({
  name: z.string().trim().min(2).max(200),
  network: z.string().trim().min(2).max(100),
  terms: z.string().trim().max(10000).default(""),
  promotionRestrictions: z.string().trim().max(5000).default(""),
  termsSourceUrl: z.string().trim().optional().transform((v) => v || null),
  active: z.boolean().default(true),
});

export async function saveProgram(user: SessionUser, input: unknown, id?: string) {
  requirePermission(user, "manageRules");
  const d = programSchema.parse(input);
  const p = id
    ? await prisma.affiliateProgram.update({ where: { id }, data: { ...d, termsReviewedAt: new Date() } })
    : await prisma.affiliateProgram.create({ data: { ...d, termsReviewedAt: d.termsSourceUrl ? new Date() : null } });
  await audit({ id: user.id, name: user.name }, id ? "program.update" : "program.create", "AffiliateProgram", p.id, { name: p.name, active: p.active });
  return p;
}
