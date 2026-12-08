import { prisma } from "@/lib/db";
import { clearDatabase, seedBase } from "@/lib/seed";
import { createContent, type NewContent } from "@/lib/workflow";
import type { SessionUser } from "@/lib/rbac";

export const PW = "kata-laluan-ujian-123";

export async function freshDb() {
  await clearDatabase();
  const { users, programs } = await seedBase(PW);
  const product = await prisma.product.create({
    data: {
      name: "Produk Ujian", description: "Penerangan ujian", targetAudience: "ujian", countries: "MY", languages: "ms,en",
      priceCents: 3990, programId: programs.shopee.id,
      links: { create: [{ url: "https://example.com/p?aff_id=ABC&sub_id=x", programId: programs.shopee.id }] },
      claims: { create: [{ text: "Kapasiti 750ml", sourceUrl: "https://example.com/spec" }] },
    },
  });
  return { users, programs, product };
}

export const GOOD_BODY = "#iklan Saya mungkin menerima komisen jika anda membeli melalui pautan ini.\n\nBotol keluli. Kapasiti 750ml.\n\nhttps://example.com/p?aff_id=ABC&sub_id=x";

export function draft(user: SessionUser, productId: string, over: Partial<NewContent> = {}) {
  return createContent(user, { title: "Ujian", productId, platform: "THREADS", country: "MY", language: "ms", contentType: "POST", body: GOOD_BODY, ...over });
}
