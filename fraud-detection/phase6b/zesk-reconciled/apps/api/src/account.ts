import type { Prisma } from "@clipx/database";
import { newId, slugify } from "@clipx/utilities";

export interface NewAccount {
  userId: string;
  email: string;
  /** Null for an account that signs in with an external identity only. */
  passwordHash: string | null;
  emailVerifiedAt: Date | null;
  termsAcceptedAt: Date | null;
  displayName: string;
  avatarUrl?: string | null;
  /** The only two roles a visitor can register as. Platform roles are assigned from the console. */
  role: "CREATOR" | "BRAND";
  organizationName?: string | undefined;
}

function usernameSeed(displayName: string): string {
  const base = displayName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 18) || "creator";
  return `${base}${Math.floor(Math.random() * 900 + 100)}`;
}

/** Creates a creator or a brand owner with their workspace. One path for password and Google sign-up. */
export async function createAccount(tx: Prisma.TransactionClient, input: NewAccount): Promise<void> {
  const { userId } = input;
  await tx.user.create({
    data: {
      id: userId,
      email: input.email,
      passwordHash: input.passwordHash,
      emailVerifiedAt: input.emailVerifiedAt,
      termsAcceptedAt: input.termsAcceptedAt,
    },
  });
  await tx.userProfile.create({
    data: { userId, displayName: input.displayName, avatarUrl: input.avatarUrl ?? null, countryCode: "IN" },
  });

  if (input.role === "CREATOR") {
    await tx.creatorProfile.create({
      data: { userId, username: usernameSeed(input.displayName), niche: [], languages: ["English"] },
    });
    await tx.userRole.create({ data: { id: newId("user"), userId, roleId: "rol_creator" } });
    return;
  }

  const orgId = newId("organization");
  const orgName = input.organizationName ?? `${input.displayName}'s workspace`;
  await tx.organization.create({
    data: {
      id: orgId,
      type: "BRAND",
      name: orgName,
      slug: `${slugify(orgName)}-${Math.floor(Math.random() * 9000 + 1000)}`,
    },
  });
  await tx.organizationBrand.create({
    data: { id: newId("brand"), organizationId: orgId, name: orgName, slug: `${slugify(orgName)}-brand` },
  });
  await tx.organizationMember.create({
    data: { id: newId("member"), organizationId: orgId, userId, roleKey: "BRAND_OWNER" },
  });
  await tx.userRole.create({
    data: { id: newId("user"), userId, roleId: "rol_brand_owner", organizationId: orgId },
  });
  await tx.user.update({ where: { id: userId }, data: { defaultWorkspaceId: orgId } });
}
