import { z } from "zod";

/** Languages a creator can list on their profile. Display names, stored as-is. */
export const CREATOR_LANGUAGES = [
  "English",
  "Hindi",
  "Bengali",
  "Marathi",
  "Telugu",
  "Tamil",
  "Gujarati",
  "Kannada",
  "Malayalam",
  "Punjabi",
  "Odia",
  "Urdu",
] as const;

const avatarUrl = z
  .string()
  .trim()
  .max(500, "Use a shorter image link.")
  .url("Use a full image link that starts with https://.")
  .refine((value) => value.startsWith("https://"), "Use an https:// image link.");

/** PATCH /me/profile. Every field is optional; send only what changed. */
export const profileEditSchema = z
  .object({
    displayName: z.string().trim().min(2, "Use at least 2 characters.").max(60, "Keep it under 60 characters.").optional(),
    avatarUrl: avatarUrl.nullable().optional(),
    bio: z.string().trim().max(280, "Keep your bio under 280 characters.").nullable().optional(),
    languages: z
      .array(z.enum(CREATOR_LANGUAGES))
      .min(1, "Choose at least one language.")
      .max(6, "Choose up to 6 languages.")
      .optional(),
  })
  .strict();

export type ProfileEditInput = z.input<typeof profileEditSchema>;

export interface CreatorProfileView {
  email: string;
  displayName: string;
  avatarUrl: string | null;
  username: string | null;
  bio: string | null;
  languages: string[];
  isCreator: boolean;
}

export type SocialAccountState = "connected" | "disconnected" | "error";

export interface SocialAccountView {
  id: string;
  platform: string;
  handle: string;
  avatarUrl: string | null;
  state: SocialAccountState;
  ownershipVerifiedAt: string | null;
  lastSyncedAt: string | null;
}
